import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { launchProcess, waitFor } from './harness.mjs';

function connect(write, read) {
  const pending = new Map();
  let nextId = 0;
  let buffer = '';
  const onClose = () => {
    for (const handler of pending.values()) handler.reject(new Error('Chromium disconnected'));
  };
  read.on('close', onClose).on('error', onClose);
  write.on('error', onClose);
  read.setEncoding('utf8').on('data', (chunk) => {
    buffer += chunk;
    let boundary;
    while ((boundary = buffer.indexOf('\0')) !== -1) {
      const message = JSON.parse(buffer.slice(0, boundary));
      buffer = buffer.slice(boundary + 1);
      const handler = pending.get(message.id);
      if (!handler) continue;
      if (message.error) handler.reject(new Error(message.error.message));
      else handler.resolve(message.result);
    }
  });
  return {
    send(method, params = {}, sessionId) {
      const id = ++nextId;
      const request = new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        write.write(JSON.stringify({ id, method, sessionId, params }) + '\0');
      });
      return Promise.race([
        request,
        new Promise((_, reject) => {
          const timeout = setTimeout(() => reject(new Error(`Chromium timed out on ${method}`)), 10000);
          timeout.unref();
          request.then(() => clearTimeout(timeout), () => clearTimeout(timeout));
        }),
      ]).finally(() => pending.delete(id));
    },
    close() { write.destroy(); read.destroy(); },
  };
}

export async function startChromium({ binary, profile, extensionDir, sandbox = true, fixtureHosts = [] }) {
  const config = join(profile, 'config');
  const cache = join(profile, 'cache');
  await Promise.all([mkdir(config, { recursive: true }), mkdir(cache, { recursive: true })]);
  const hostRules = [...fixtureHosts.map(host => `MAP ${host} 127.0.0.1`),
    'MAP * ~NOTFOUND', 'EXCLUDE localhost', 'EXCLUDE 127.0.0.1'];
  const instance = launchProcess(binary, [
    '--headless=new',
    '--no-first-run',
    '--no-default-browser-check',
    '--no-proxy-server',
    `--host-resolver-rules=${hostRules.join(', ')}`,
    '--disable-background-networking',
    '--disable-component-update',
    '--remote-debugging-pipe',
    '--enable-unsafe-extension-debugging',
    `--user-data-dir=${profile}`,
    ...(sandbox ? [] : ['--no-sandbox']),
    'about:blank',
  ], { XDG_CONFIG_HOME: config, XDG_CACHE_HOME: cache }, ['pipe', 'pipe']);
  let cdp;
  try {
    cdp = connect(instance.stdio[3], instance.stdio[4]);
    const version = await cdp.send('Browser.getVersion');
    const { id } = await cdp.send('Extensions.loadUnpacked', { path: extensionDir });

    async function attach(targetId) {
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
      const send = (method, params) => cdp.send(method, params, sessionId);
      return {
        targetId,
        async evaluate(expression, userGesture = false) {
          const result = await send('Runtime.evaluate', {
            expression,
            userGesture,
            awaitPromise: true,
            returnByValue: true,
          });
          if (result.exceptionDetails) {
            throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
          }
          return result.result?.value;
        },
        async click(selector) {
          const bounds = await this.evaluate(`(() => {
            const element = document.querySelector(${JSON.stringify(selector)});
            if (!element) throw new Error('Missing element');
            element.scrollIntoView({ block: 'center' });
            const { x, y, width, height } = element.getBoundingClientRect();
            return { x: x + width / 2, y: y + height / 2 };
          })()`);
          await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...bounds });
          await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...bounds });
        },
        async screenshot() {
          const { data } = await send('Page.captureScreenshot', { format: 'png' });
          return Buffer.from(data, 'base64');
        },
        activate() { return cdp.send('Target.activateTarget', { targetId }); },
        emulateColorScheme(value) {
          return send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] });
        },
        async navigate(url) {
          await send('Page.navigate', { url });
          await waitFor('Chromium navigation to ' + url, async () =>
            this.evaluate(`location.href === ${JSON.stringify(url)} && document.readyState === 'complete'`));
        },
        close() { return cdp.send('Target.closeTarget', { targetId }); },
      };
    }

    async function open(url, { background = false } = {}) {
      const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', background });
      const tab = await attach(targetId);
      await tab.navigate(url);
      return tab;
    }

    return {
      version: version.product,
      origin: 'chrome-extension://' + id,
      open,
      async reloadExtension() {
        const management = await open('chrome://extensions/');
        try {
          await management.evaluate(`chrome.developerPrivate.reload(${JSON.stringify(id)}, { failQuietly: false })`);
        } finally {
          await management.close();
        }
      },
      async grantHost(dashboard, origins) {
        // Headless Chrome has no permission prompt controls. Preapprove the
        // localhost fixture in the disposable profile, then exercise the
        // extension's optional-permission request and observe its real events.
        const management = await open('chrome://extensions/');
        try {
          for (const origin of origins) {
            await management.evaluate(`chrome.developerPrivate.addHostPermission(${JSON.stringify(id)}, ${JSON.stringify(origin)})`);
          }
        } finally {
          await management.close();
        }
        await dashboard.activate();
        return dashboard.evaluate(`chrome.permissions.request({ origins: ${JSON.stringify(origins)} })`, true);
      },
      async actionPopup(dashboard, fixture) {
        await fixture.activate();
        await dashboard.evaluate('chrome.windows.getCurrent().then(window => chrome.action.openPopup({windowId: window.id}))');
        const target = await waitFor('Chromium toolbar popup', async () => {
          const { targetInfos } = await cdp.send('Target.getTargets');
          return targetInfos.find(({ url }) => url.endsWith('/ui/popup.html'));
        }, 4000);
        return attach(target.targetId);
      },
      async close() {
        await cdp.send('Browser.close').catch(() => {});
        cdp.close();
        await instance.stop();
      },
    };
  } catch (error) {
    cdp?.close();
    await instance.stop();
    throw new Error('Chromium startup failed\n' + instance.log, { cause: error });
  }
}
