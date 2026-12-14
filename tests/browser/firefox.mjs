import { createServer } from 'node:net';
import { launchProcess, waitFor } from './harness.mjs';

async function availablePort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).on('error', reject));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

export async function startFirefox({ binary, geckodriver, extensionDir, addonPackage }) {
  const port = await availablePort();
  const root = `http://127.0.0.1:${port}`;
  const driver = launchProcess(geckodriver, ['--host', '127.0.0.1', '--port', String(port)]);
  let session;

  async function request(path, method = 'GET', body) {
    const response = await fetch(root + path, {
      method,
      body: body && JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(30000),
    });
    const { value } = await response.json();
    if (!response.ok) throw new Error(value?.message || String(response.status));
    return value;
  }
  const command = (path, method, body) => request('/session/' + session + path, method, body);

  try {
    await waitFor('geckodriver', async () => (await request('/status')).ready, 12000);
    const { sessionId, capabilities } = await request('/session', 'POST', {
      capabilities: {
        alwaysMatch: {
          browserName: 'firefox',
          'moz:firefoxOptions': {
            binary,
            args: ['-headless', '-remote-allow-system-access'],
            prefs: {
              'extensions.webextOptionalPermissionPrompts': false,
              'network.proxy.type': 1,
              'network.proxy.http': '127.0.0.1',
              'network.proxy.http_port': port,
              'network.proxy.ssl': '127.0.0.1',
              'network.proxy.ssl_port': port,
              'network.proxy.no_proxies_on': 'localhost, 127.0.0.1',
            },
          },
        },
      },
    });
    session = sessionId;
    const addonId = await command('/moz/addon/install', 'POST', {
      path: addonPackage || extensionDir,
      temporary: true,
    });
    await command('/moz/context', 'POST', { context: 'chrome' });
    const origin = await command('/execute/sync', 'POST', {
      script: 'return WebExtensionPolicy.getByID(arguments[0]).getURL("");',
      args: [addonId],
    });
    await command('/moz/context', 'POST', { context: 'content' });

    async function open(url) {
      const { handle } = await command('/window/new', 'POST', { type: 'tab' });
      const activate = () => command('/window', 'POST', { handle });
      const tab = {
        activate,
        async navigate(address) {
          await activate();
          await command('/url', 'POST', { url: address });
        },
        async evaluate(expression) {
          await activate();
          return command('/execute/async', 'POST', {
            script: `const callback = arguments[0];
              Promise.resolve().then(() => (${expression})).then(callback,
                error => callback({driverError: error.message, stack: error.stack}));`,
            args: [],
          }).then((value) => {
            if (value?.driverError) throw new Error(value.driverError + '\n' + value.stack);
            return value;
          });
        },
        async click(selector) {
          await activate();
          const element = await command('/element', 'POST', { using: 'css selector', value: selector });
          await command('/element/' + Object.values(element)[0] + '/click', 'POST', {});
        },
        async screenshot() {
          await activate();
          return Buffer.from(await command('/screenshot'), 'base64');
        },
        async close() {
          await activate();
          await command('/window', 'DELETE');
        },
      };
      await tab.navigate(url);
      return tab;
    }

    return {
      version: 'Firefox/' + capabilities.browserVersion,
      origin: origin.replace(/\/$/, ''),
      open,
      close: async () => {
        await command('', 'DELETE').catch(() => {});
        await driver.stop();
      },
    };
  } catch (error) {
    if (session) await command('', 'DELETE').catch(() => {});
    await driver.stop();
    throw new Error('Firefox startup failed\n' + driver.log, { cause: error });
  }
}
