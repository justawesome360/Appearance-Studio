import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { startChromium } from './chromium.mjs';
import { startFirefox } from './firefox.mjs';
import { waitFor } from './harness.mjs';
import { checkEditors } from './editors.mjs';

const dist = fileURLToPath(new URL('../../dist/', import.meta.url));
const [html, css, duckDuckGoHtml, codexHtml, translateHtml, applicationHtml] = await Promise.all([
  readFile(new URL('./fixtures/site.html', import.meta.url)),
  readFile(new URL('./fixtures/site.css', import.meta.url)),
  readFile(new URL('./fixtures/duckduckgo.html', import.meta.url)),
  readFile(new URL('./fixtures/codex.html', import.meta.url)),
  readFile(new URL('./fixtures/translate.html', import.meta.url)),
  readFile(new URL('./fixtures/application.html', import.meta.url)),
]);
const matrix = process.env.STUDIO_BROWSER ?? 'chromium';
const hosts = ['http://localhost/*'];
const colors = {
  original: 'rgb(34, 68, 102)',
  domain: 'rgb(27, 88, 167)',
  page: 'rgb(111, 39, 171)',
};
const getColor = 'getComputedStyle(document.querySelector(".fixture-target")).color';
const webext = '(globalThis.browser ?? chrome)';

async function startFixture() {
  const resourceLoads = [];
  const server = createServer((request, response) => {
    if (request.url === '/fixture.css') {
      response.writeHead(200, { 'Content-Type': 'text/css' }).end(css);
    } else if (request.url === '/duckduckgo') {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(duckDuckGoHtml);
    } else if (request.url === '/codex') {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(codexHtml);
    } else if (request.url === '/translate') {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(translateHtml);
    } else if (request.url === '/application') {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(applicationHtml);
    } else if (request.url === '/forbidden.png') {
      resourceLoads.push(request.url);
      response.writeHead(404).end();
    } else if (request.url === '/favicon.ico') {
      response.writeHead(404).end();
    } else {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
    }
  });
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).on('error', reject));
  return { root: 'http://localhost:' + server.address().port, server, resourceLoads };
}

function moduleCall(origin, path, expression) {
  return `(async () => {
    const module = await import(${JSON.stringify(origin + path)});
    return ${expression};
  })()`;
}

async function applyAdapterFixture(dashboard, website, origin, hostname, appearance) {
  const configuration = await dashboard.evaluate(moduleCall(origin, '/site/render.js',
    `(async () => {
      const { normalizeState } = await import(${JSON.stringify(origin + '/core/state.js')});
      const state = normalizeState({ profiles: [{
        id: "adapter-fixture", name: "Adapter fixture", kind: "domain",
        pattern: ${JSON.stringify(hostname)}, appearance: ${JSON.stringify(appearance)},
      }] });
      return module.renderWebsite(state, new URL(${JSON.stringify('https://' + hostname + '/')}), false);
    })()`));
  await website.evaluate(`(() => {
    const style = document.createElement('style');
    style.id = 'integration-adapter';
    style.textContent = ${JSON.stringify(configuration.css)};
    document.head.append(style);
  })()`);
  return () => website.evaluate('document.querySelector("#integration-adapter").remove()');
}

function computedStyle(page, selector, property, pseudo = null) {
  return page.evaluate(`getComputedStyle(
    document.querySelector(${JSON.stringify(selector)}), ${JSON.stringify(pseudo)}
  ).getPropertyValue(${JSON.stringify(property)}).trim()`);
}

async function readState(dashboard, origin) {
  return dashboard.evaluate(moduleCall(origin, '/core/state.js', 'module.getState()'));
}

async function saveState(dashboard, origin, patch) {
  return dashboard.evaluate(moduleCall(origin, '/core/state.js', `module.saveState(${JSON.stringify(patch)})`));
}

async function expectColor(page, color) {
  let last;
  try {
    await waitFor('fixture heading color ' + color, async () => (last = await page.evaluate(getColor)) === color, 12000);
  } catch (error) {
    throw new Error(`Fixture color was ${last}, expected ${color}`, { cause: error });
  }
}

async function grant(browser, dashboard) {
  if (browser.grantHost) {
    assert.equal(await browser.grantHost(dashboard, hosts), true);
    return;
  }
  // Gecko's temporary test profile auto-accepts permission prompts. Trigger the
  // production API from a real click to exercise its user activation requirement.
  await dashboard.evaluate(`(() => {
    const grant = document.createElement('button');
    grant.id = 'integration-grant';
    grant.textContent = 'Grant localhost';
    grant.addEventListener('click', () => ${webext}.permissions.request({ origins: ${JSON.stringify(hosts)} }));
    document.body.prepend(grant);
  })()`);
  await dashboard.click('#integration-grant');
  await dashboard.evaluate('document.querySelector("#integration-grant").remove()');
}

async function install(kind, chromiumExtensionDir = join(dist, 'chromium'), fixtureHosts = []) {
  if (kind === 'firefox') return startFirefox({
    binary: process.env.FIREFOX_BIN || '/usr/bin/firefox',
    geckodriver: process.env.GECKODRIVER_BIN || 'geckodriver',
    extensionDir: join(dist, 'firefox'),
    addonPackage: join(dist, 'appearance-studio-firefox.zip'),
  });
  const profile = await mkdtemp(join(tmpdir(), 'appearance-studio-chromium-'));
  try {
    const browser = await startChromium({
      binary: process.env.CHROMIUM_BIN || '/usr/bin/chromium',
      profile,
      extensionDir: chromiumExtensionDir,
      fixtureHosts,
      sandbox: process.env.STUDIO_CHROMIUM_NO_SANDBOX !== '1',
    });
    return { ...browser, close: async () => {
      await browser.close();
      await rm(profile, { recursive: true, force: true });
    } };
  } catch (error) {
    await rm(profile, { recursive: true, force: true });
    throw error;
  }
}

for (const kind of matrix === 'all' ? ['chromium', 'firefox'] : [matrix]) {
  if (!['chromium', 'firefox'].includes(kind)) throw new Error('STUDIO_BROWSER must be chromium, firefox, or all.');

  test(kind + ' installs an isolated build and customizes a website', async (suite) => {
    const fixture = await startFixture();
    suite.after(() => { fixture.server.closeAllConnections(); fixture.server.close(); });
    const browser = await install(kind);
    suite.after(() => browser.close());
    suite.diagnostic(browser.version);
    const dashboard = await browser.open(browser.origin + '/ui/dashboard.html');
    const website = await browser.open(fixture.root + '/home');
    const permissions = () => dashboard.evaluate(`${webext}.permissions.getAll()`);
    const siteProfile = {
      id: 'fixture-site', name: 'Fixture site', kind: 'url-prefix', pattern: fixture.root + '/',
      enabled: true, appearanceEnabled: false,
      css: '.fixture-target { color: rgb(27, 88, 167) !important }',
    };
    const pageProfile = {
      ...siteProfile, id: 'fixture-page', name: 'Fixture page', kind: 'url',
      pattern: fixture.root + '/inside',
      css: '.fixture-target { color: rgb(111, 39, 171) !important }',
    };
    const fixtureTabId = () => dashboard.evaluate(`${webext}.tabs.query({}).then(tabs => tabs.find(tab => tab.url?.startsWith(${JSON.stringify(fixture.root)}))?.id)`);
    let imageId;
    let secondImageId;

    await suite.test('installs with zero granted website origins and leaves original styling intact', async () => {
      assert.deepEqual((await permissions()).origins ?? [], []);
      await saveState(dashboard, browser.origin, { profiles: [siteProfile, pageProfile] });
      assert.equal((await readState(dashboard, browser.origin)).profiles.length, 2);
      await expectColor(website, colors.original);
    });

    await suite.test('applies granted profile CSS and responds to same-document history changes', async () => {
      await grant(browser, dashboard);
      await waitFor('localhost permission', async () => (await permissions()).origins.includes(hosts[0]));
      await expectColor(website, colors.domain);
      const identity = await website.evaluate('window.fixtureIdentity = crypto.randomUUID()');
      await website.evaluate('history.pushState({}, "", "/inside")');
      await expectColor(website, colors.page);
      await website.evaluate('history.pushState({}, "", "/outside")');
      await expectColor(website, colors.domain);
      assert.equal(await website.evaluate('window.fixtureIdentity'), identity);
    });

    await suite.test('live preview swaps and restores injected CSS', async () => {
      const tabId = await fixtureTabId();
      assert.ok(Number.isInteger(tabId));
      await dashboard.evaluate(moduleCall(browser.origin, '/site/client.js',
        `module.previewWebsite(${tabId}, ${JSON.stringify({
          ...siteProfile, css: '.fixture-target { color: rgb(111, 39, 171) !important }',
        })})`));
      await expectColor(website, colors.page);
      await dashboard.evaluate(moduleCall(browser.origin, '/site/client.js', `module.clearWebsitePreview(${tabId})`));
      await expectColor(website, colors.domain);
    });

    await suite.test('picks an element and applies an appearance override without changing another control', async () => {
      const tabId = await fixtureTabId();
      await dashboard.evaluate(moduleCall(browser.origin, '/site/client.js',
        `(() => {
          window.pickerResult = { pending: true };
          module.pickElement(${tabId}).then(
            selector => { window.pickerResult = { selector }; },
            error => { window.pickerResult = { error: error.message }; },
          );
          return true;
        })()`));
      await waitFor('element picker', () => website.evaluate('document.body.textContent.includes("Esc to cancel")'));
      await website.click('#page-header button');
      const result = await waitFor('element selector', () => dashboard.evaluate('window.pickerResult.pending ? null : window.pickerResult'));
      assert.equal(result.error, undefined);
      assert.equal(await website.evaluate(`document.querySelector(${JSON.stringify(result.selector)}).textContent`), 'Header button');
      const buttonColor = 'getComputedStyle(document.querySelector("#page-header button")).color';
      const originalColor = await website.evaluate(buttonColor);
      await saveState(dashboard, browser.origin, { profiles: [{
        ...siteProfile,
        elements: [{ id: 'fixture-element', selector: result.selector, appearance: {
          colors: { panel: '#ffffff', text: '#24476a' }, glass: { surfaceOpacity: 100 },
        } }],
      }] });
      await waitFor('picked element appearance', async () => (await website.evaluate(buttonColor)) === 'rgb(36, 71, 106)');
      await expectColor(website, colors.domain);
      await saveState(dashboard, browser.origin, { profiles: [siteProfile] });
      await waitFor('original element appearance', async () => (await website.evaluate(buttonColor)) === originalColor);
    });

    await suite.test('rejects an external CSS resource and removes styles when disabled', async () => {
      await saveState(dashboard, browser.origin, {
        profiles: [{ ...siteProfile, css: `.fixture-target { background-image: url("${fixture.root}/forbidden.png") }` }],
      });
      await expectColor(website, colors.original);
      assert.deepEqual(fixture.resourceLoads, []);
      await saveState(dashboard, browser.origin, { profiles: [siteProfile], enabled: true });
      await expectColor(website, colors.domain);
      await saveState(dashboard, browser.origin, { enabled: false });
      await expectColor(website, colors.original);
    });

    await suite.test('restores appearance on permission revocation', async () => {
      await saveState(dashboard, browser.origin, { enabled: true });
      await expectColor(website, colors.domain);
      assert.equal(await dashboard.evaluate(`${webext}.permissions.remove({origins:${JSON.stringify(hosts)}})`), true);
      await expectColor(website, colors.original);
      assert.deepEqual((await permissions()).origins ?? [], []);
    });

    await suite.test('extracts a wallpaper palette and persists the deduplicated wallpaper across dashboard loads', async () => {
      const result = await dashboard.evaluate(moduleCall(browser.origin, '/core/assets.js',
        `(async () => {
          const canvas = new OffscreenCanvas(32, 32);
          const context = canvas.getContext('2d');
          context.fillStyle = '#315689';
          context.fillRect(0, 0, 32, 32);
          context.fillStyle = '#e99b53';
          context.fillRect(0, 0, 16, 32);
          const blob = await canvas.convertToBlob({ type: 'image/png' });
          const file = new File([blob], 'fixture.png', {type:'image/png'});
          const first = await module.storeImage(file);
          const second = await module.storeImage(file);
          const palette = await module.extractPalette(file);
          context.fillStyle = '#42a176';
          context.fillRect(0, 0, 32, 32);
          const alternate = await module.storeImage(new File(
            [await canvas.convertToBlob({ type: 'image/png' })], 'alternate.png', { type: 'image/png' }
          ));
          return { first, second, alternate, palette };
        })()`));
      imageId = result.first.id ?? result.first;
      secondImageId = result.alternate.id ?? result.alternate;
      assert.match(imageId, /^img-[a-f0-9]{64}$/);
      assert.equal(result.second.id ?? result.second, imageId);
      assert.ok(Object.values(result.palette).length >= 2);
      const state = await readState(dashboard, browser.origin);
      await saveState(dashboard, browser.origin, {
        ui: { dashboard: { ...state.ui.dashboard, background: {
          ...state.ui.dashboard.background, mode: 'image', image: imageId,
        } } },
      });
      const secondPage = await browser.open(browser.origin + '/ui/dashboard.html');
      assert.equal((await readState(secondPage, browser.origin)).ui.dashboard.background.image, imageId);
      const data = await secondPage.evaluate(moduleCall(browser.origin, '/core/assets.js',
        `module.readAssetURL(${JSON.stringify(imageId)})`));
      assert.match(data, /^data:image\/(png|webp);base64,/);
      await secondPage.close();
    });

    await suite.test('round-trips a portable theme and leaves imported website access inactive', async () => {
      const { ui } = await readState(dashboard, browser.origin);
      const payload = { id: 'portable-fixture', name: 'Fixture wallpaper', appearance: ui.dashboard };
      const result = await dashboard.evaluate(moduleCall(browser.origin, '/core/transfer.js',
        `(async () => {
          const theme = await module.createTransfer('theme', ${JSON.stringify(payload)});
          const restored = await module.parseTransfer(JSON.stringify(theme));
          const profile = await module.createTransfer('profile', ${JSON.stringify(siteProfile)});
          const imported = await module.parseTransfer(JSON.stringify(profile));
          return { inventory: theme.assets.map(({id}) => id), restored, imported };
        })()`));
      assert.deepEqual(result.inventory, [imageId]);
      assert.equal(result.restored.payload.appearance.background.image, imageId);
      assert.equal(result.imported.payload.enabled, false);
      assert.deepEqual((await permissions()).origins ?? [], []);
    });

    await suite.test('changes website slideshow layers without affecting the composer', async () => {
      const state = await readState(dashboard, browser.origin);
      await grant(browser, dashboard);
      await saveState(dashboard, browser.origin, {
        profiles: [{ ...siteProfile, appearanceEnabled: true, appearance: {
          ...state.ui.dashboard,
          background: {
            ...state.ui.dashboard.background, mode: 'slideshow',
            slides: [imageId, secondImageId], shuffle: false, interval: 600, fade: 0,
          },
        } }],
      });
      await website.activate();
      const activeImage = `Array.from(document.querySelectorAll('[data-as-wallpaper]'))
        .find(node => node.style.getPropertyValue('--as-wallpaper-opacity') === '1')?.style
        .getPropertyValue('--as-wallpaper-url')`;
      const first = await waitFor('first slideshow image', () => website.evaluate(activeImage));
      const tabId = await fixtureTabId();
      await dashboard.evaluate(moduleCall(browser.origin, '/site/client.js',
        `(async () => {
          await ${webext}.tabs.update(${tabId}, { active: true });
          return module.stepWebsiteSlideshow(${tabId}, 1);
        })()`));
      await waitFor('alternate slideshow image', async () => {
        const next = await website.evaluate(activeImage);
        return next && next !== first;
      });
      assert.equal(await website.evaluate(`getComputedStyle(document.querySelector('[data-as-background="website"]')).pointerEvents`), 'none');
      await website.click('#prompt-textarea');
      assert.equal(await website.evaluate('document.activeElement.id'), 'prompt-textarea');
      await saveState(dashboard, browser.origin, { profiles: [siteProfile] });
      await waitFor('removed slideshow layer', () => website.evaluate('!document.querySelector("[data-as-wallpaper]")'));
    });

    await suite.test('themes generic cards and tiles inside content without coating the layout', async () => {
      await saveState(dashboard, browser.origin, { profiles: [{ ...siteProfile, appearanceEnabled: true, appearance: {
        colors: { panel: '#4c6f8a' },
        background: { mode: 'gradient' },
        glass: { finish: 'aero', surfaceOpacity: 100 },
      } }] });
      await waitFor('generic tile color', async () =>
        (await computedStyle(website, '#fixture-tile', 'background-color')) === 'rgb(76, 111, 138)');
      assert.equal(await computedStyle(website, '[data-testid="fixture-card"]', 'background-color'), 'rgb(76, 111, 138)');
      assert.equal(await computedStyle(website, '#page-canvas', 'background-image'), 'none');
      assert.equal(await computedStyle(website, '#page-canvas', 'background-color'), 'rgba(0, 0, 0, 0)');
      await saveState(dashboard, browser.origin, { profiles: [siteProfile] });
    });

    await suite.test('reveals wallpaper through unfamiliar app shells and discovers bounded components', async () => {
      const app = await browser.open(fixture.root + '/application');
      const backgroundColor = (selector, pseudo = null) => computedStyle(app, selector, 'background-color', pseudo);
      try {
        assert.equal(await backgroundColor('#app'), 'rgb(240, 241, 244)');
        assert.equal(await backgroundColor('main'), 'rgb(250, 250, 250)');
        const replacement = { ...siteProfile, appearanceEnabled: true, appearance: {
          background: { mode: 'image', wallpaper: 'frutiger-aero' },
          colors: { panel: '#4c6f8a' },
          glass: { finish: 'aero', blur: 8, surfaceOpacity: 100 },
          border: { width: 4 },
        } };
        await saveState(dashboard, browser.origin, { profiles: [replacement] });
        await waitFor('all page canvas layers clear', async () =>
          (await backgroundColor('#app')) === 'rgba(0, 0, 0, 0)'
          && (await backgroundColor('main')) === 'rgba(0, 0, 0, 0)');
        assert.equal(await backgroundColor('#route'), 'rgba(0, 0, 0, 0)');
        assert.equal(await backgroundColor('#route', '::before'), 'rgba(0, 0, 0, 0)');
        assert.match(await computedStyle(app, '[data-as-wallpaper="0"]', 'background-image'), /^url\("data:image\//);
        assert.equal(await computedStyle(app, '[data-as-background="website"]', 'content', '::after'), 'none');
        assert.equal(await computedStyle(app, '.g8', 'backdrop-filter'), 'none');
        assert.equal(await backgroundColor('.g8'), 'rgb(76, 111, 138)');
        assert.equal(await backgroundColor('.g9'), 'rgba(0, 0, 0, 0)');
        for (const selector of ['clip-entry:first-child', 'clip-entry:last-child', '.j7']) {
          assert.equal(await backgroundColor(selector), 'rgb(76, 111, 138)');
          assert.match(await computedStyle(app, selector, 'filter', '::before'), /blur\(8px\)/);
        }
        assert.equal(await computedStyle(app, '.j7', 'border-top-width'), '1px');
        assert.match(await computedStyle(app, '.j7', 'box-shadow'), /4px inset|inset .*4px/);
        assert.equal(await backgroundColor('.rail'), 'rgb(245, 245, 245)');
        assert.match(await computedStyle(app, '.a1', 'background-image'), /^linear-gradient/);
        assert.equal(await computedStyle(app, 'img', 'filter'), 'none');
        await app.click('#lookup');
        assert.equal(await app.evaluate('document.activeElement.id'), 'lookup');

        await app.evaluate(`(() => {
          const route = document.querySelector('#route');
          const replacement = document.createElement('route-frame');
          replacement.id = 'next-route';
          replacement.style.backgroundColor = 'rgb(199, 200, 201)';
          replacement.style.position = 'fixed';
          replacement.style.inset = '0';
          replacement.append(...route.childNodes);
          route.replaceWith(replacement);
          document.querySelector('[data-as-background="website"]').remove();
          document.querySelector('#shade').hidden = false;
        })()`);
        await waitFor('replacement shell clears without a navigation', async () =>
          (await backgroundColor('#next-route')) === 'rgba(0, 0, 0, 0)'
          && await app.evaluate('document.querySelectorAll("[data-as-background=website]").length === 1'));
        assert.equal(await backgroundColor('#shade'), 'rgb(31, 44, 57)');
        await saveState(dashboard, browser.origin, { profiles: [siteProfile] });
        await waitFor('native app surfaces restored', async () =>
          (await backgroundColor('#next-route')) === 'rgb(199, 200, 201)');
        assert.equal(await backgroundColor('#app'), 'rgb(240, 241, 244)');
        assert.equal(await backgroundColor('.g9'), 'rgb(255, 255, 255)');
        assert.ok(await app.evaluate('!document.querySelector("[data-as-page-canvas], [data-as-found-surface], [data-as-background]")'));
      } finally {
        await dashboard.activate();
        await app.close();
      }
    });

    await suite.test('blurs website glass texture separately and preserves native decorations', async () => {
      await website.activate();
      const profile = { ...siteProfile, appearanceEnabled: true, appearance: {
        background: { mode: 'gradient' },
        glass: { finish: 'aero', blur: 28, backdrop: 9, surfaceOpacity: 0 },
      } };
      await saveState(dashboard, browser.origin, { profiles: [profile] });
      const tileStyle = (property, pseudo = null) => computedStyle(website, '#fixture-tile', property, pseudo);
      await waitFor('blurred material on the free pseudo-element', async () =>
        (await tileStyle('filter', '::after')).includes('blur(28px)'));
      assert.equal(await tileStyle('content', '::before'), '"Native badge"');
      assert.equal(await tileStyle('pointer-events', '::after'), 'none');
      assert.equal(await tileStyle('filter'), 'none');
      assert.match(await tileStyle('backdrop-filter'), /blur\(9px\)/);
      assert.equal(await tileStyle('background-image'), 'none');
      assert.equal(await computedStyle(website, '[data-as-background="website"]', 'content', '::after'), 'none');
      assert.equal(await computedStyle(website, '#fixture-card-with-pseudos', 'content', '::before'), '"Native start"');
      assert.equal(await computedStyle(website, '#fixture-card-with-pseudos', 'content', '::after'), '"Native end"');
      assert.match(await computedStyle(website, '#fixture-card-with-pseudos > as-website-texture', 'filter'), /blur\(28px\)/);
      assert.equal(await computedStyle(website, '#fixture-card-with-pseudos', 'background-image'), 'none');

      await website.evaluate(`(() => {
        const tile = document.createElement('div');
        tile.className = 'tile';
        tile.id = 'late-tile';
        tile.textContent = 'Late tile';
        document.querySelector('#page-canvas [role="main"]').append(tile);
      })()`);
      await waitFor('blurred texture on newly rendered tile', async () =>
        (await computedStyle(website, '#late-tile', 'filter', '::before')).includes('blur(28px)'));

      await saveState(dashboard, browser.origin, { profiles: [{ ...profile, appearance: {
        ...profile.appearance, glass: { ...profile.appearance.glass, blur: 2 },
      } }] });
      await waitFor('texture slider updates the layer', async () => (await tileStyle('filter', '::after')).includes('blur(2px)'));
      assert.match(await tileStyle('backdrop-filter'), /blur\(9px\)/);
      await saveState(dashboard, browser.origin, { profiles: [siteProfile] });
      await waitFor('website texture layer cleanup', () => website.evaluate('!document.querySelector("[data-as-website-texture]")'));
      assert.equal(await tileStyle('content', '::before'), '"Native badge"');
      assert.equal(await tileStyle('content', '::after'), 'none');
      assert.equal(await tileStyle('position'), 'static');
      assert.equal(await website.evaluate('document.querySelector("as-website-texture")'), null);
    });

    await suite.test('applies independent ChatGPT panels and removes the native white backdrops', async () => {
      const clear = await applyAdapterFixture(dashboard, website, browser.origin, 'chatgpt.com', {
        background: { mode: 'gradient' },
        syncSurfaces: false,
        glass: { finish: 'aero', surfaceOpacity: 100 },
        surfaces: {
          sidebar: { color: '#2c5684' },
          nav: { color: '#693454' },
          composer: { color: '#397159' },
          assistant: { color: '#3e5361' },
        },
      });
      try {
        const background = selector => computedStyle(website, selector, 'background-color');
        assert.equal(await background('#stage-slideover-sidebar'), 'rgb(44, 86, 132)');
        assert.equal(await background('.bg-token-sidebar-surface-primary'), 'rgba(0, 0, 0, 0)');
        assert.equal(await background('#page-header'), 'rgb(105, 52, 84)');
        assert.equal(await background('#composer-background'), 'rgb(57, 113, 89)');
        assert.equal(await background('[data-message-author-role="assistant"]'), 'rgb(62, 83, 97)');
        assert.equal(await background('#thread'), 'rgba(0, 0, 0, 0)');
        assert.equal(await computedStyle(website, '#thread-bottom-container', 'background-image', '::before'), 'none');
        await website.click('#prompt-textarea');
        assert.equal(await website.evaluate('document.activeElement.id'), 'prompt-textarea');
      } finally {
        await clear();
      }
    });

    await suite.test('themes DuckDuckGo promotional cards and search panels without coating the canvas', async () => {
      const duckDuckGo = await browser.open(fixture.root + '/duckduckgo');
      try {
        await applyAdapterFixture(dashboard, duckDuckGo, browser.origin, 'duckduckgo.com', {
          colors: { panel: '#4c6f8a' },
          background: { mode: 'gradient' },
          glass: { finish: 'aero', surfaceOpacity: 100 },
        });
        for (const selector of [
          '[data-testid^="cta-cards-"] li:first-child', '[data-testid^="cta-cards-"] li:last-child',
          '[class*="__chatModeNotice"]', '[class*="inline-ai-search-box-module"]',
          'article[data-testid="result"]', '[data-testid="related-questions"]',
        ]) {
          assert.equal(await computedStyle(duckDuckGo, selector, 'background-color'), 'rgb(76, 111, 138)');
          assert.notEqual(await computedStyle(duckDuckGo, selector, 'background-image'), 'none');
        }
        assert.notEqual(await computedStyle(duckDuckGo, '#header_wrapper', 'background-color'), 'rgb(255, 255, 255)');
        assert.equal(await computedStyle(duckDuckGo, '#header', 'background-color'), 'rgba(0, 0, 0, 0)');
        assert.equal(await computedStyle(duckDuckGo, 'main', 'background-image'), 'none');
        assert.equal(await computedStyle(duckDuckGo, 'main', 'background-color'), 'rgba(0, 0, 0, 0)');
        assert.equal(await computedStyle(duckDuckGo, '#home-content', 'background-image'), 'none');
        await duckDuckGo.click('textarea[name="q"]');
        assert.equal(await duckDuckGo.evaluate('document.activeElement.name'), 'q');
      } finally {
        await duckDuckGo.close();
      }
    });

    await suite.test('themes both Google Translate panes with a clear language strip', async () => {
      await dashboard.activate();
      const translate = await browser.open(fixture.root + '/translate');
      try {
        await applyAdapterFixture(dashboard, translate, browser.origin, 'translate.google.com', {
          colors: { panel: '#4c6f8a' }, background: { mode: 'gradient' },
          glass: { finish: 'aero', surfaceOpacity: 100 }, typography: { textOutline: 'light' },
        });
        for (const selector of ['[jsname="qIkIQe"]', '.QcsUad']) {
          assert.equal(await computedStyle(translate, selector, 'background-color'), 'rgb(76, 111, 138)');
        }
        assert.equal(await computedStyle(translate, '.ccvoYb', 'background-color'), 'rgba(0, 0, 0, 0)');
        assert.equal(await computedStyle(translate, '.X4DQ0', 'background-image', '::after'), 'none');
        assert.equal(await computedStyle(translate, 'textarea', '-webkit-text-stroke-width'), '2px');
        assert.equal(await computedStyle(translate, 'textarea', '-webkit-text-fill-color'), 'rgb(255, 255, 255)');
        await translate.click('textarea');
        assert.equal(await translate.evaluate('document.activeElement.localName'), 'textarea');
      } finally {
        await translate.close();
      }
    });

    await suite.test('renders all 44 bundled gallery entries and searches by title', async () => {
      await dashboard.navigate(browser.origin + '/ui/dashboard.html#themes');
      await waitFor('44 gallery entries', () =>
        dashboard.evaluate('document.querySelectorAll("[data-theme-id]").length === 44'));
      if (process.env.STUDIO_GALLERY_SCREENSHOT) {
        await writeFile(process.env.STUDIO_GALLERY_SCREENSHOT, await dashboard.screenshot());
      }
      await dashboard.evaluate(`(() => {
        const search = document.querySelector('#theme-search');
        search.value = 'Frutiger Aero';
        search.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      await waitFor('Frutiger Aero search result', () =>
        dashboard.evaluate('document.querySelectorAll("[data-theme-id]").length === 1'));
      assert.match(await dashboard.evaluate('document.querySelector("[data-theme-id]").textContent'), /Frutiger Aero/i);
    });

    await suite.test('loads the popup with appearance independent from the Dashboard', async () => {
      const { ui } = await readState(dashboard, browser.origin);
      await saveState(dashboard, browser.origin, { ui: {
        syncPopup: false,
        dashboard: { ...ui.dashboard, colors: { ...ui.dashboard.colors, accent: '#bc3590' } },
        popup: { ...ui.popup, colors: { ...ui.popup.colors, accent: '#235799' } },
      } });
      const popup = browser.actionPopup
        ? await browser.actionPopup(dashboard, website)
        : await browser.open(browser.origin + '/ui/popup.html');
      await waitFor('popup controls', () => popup.evaluate('Boolean(document.querySelector("#enable-site"))'));
      const accent = 'getComputedStyle(document.documentElement).getPropertyValue("--as-accent").trim()';
      await waitFor('independent popup colors', async () => (await popup.evaluate(accent)) === '#235799');
      assert.equal(await dashboard.evaluate(accent), '#bc3590');
      await popup.close();
    });

    await suite.test('pauses one hostname even when a global profile is enabled', async () => {
      const { profiles, enabled } = await readState(dashboard, browser.origin);
      const global = { ...siteProfile, id: 'pause-global', kind: 'global', pattern: '' };
      let popup;
      try {
        await saveState(dashboard, browser.origin, { profiles: [global], enabled: true });
        await expectColor(website, colors.domain);
        if (browser.actionPopup) {
          popup = await browser.actionPopup(dashboard, website);
          await waitFor('toolbar identifies localhost', () => popup.evaluate('document.querySelector("#site-title").textContent === "localhost"'));
          await popup.evaluate('document.querySelector("#pause-site").click()');
          await waitFor('site-specific resume action', () => popup.evaluate('document.querySelector("#enable-site").textContent.includes("Resume on this site")'));
        } else await saveState(dashboard, browser.origin, { pausedSites: ['localhost'] });
        await expectColor(website, colors.original);
        const paused = await readState(dashboard, browser.origin);
        assert.equal(paused.enabled, true);
        assert.equal(paused.profiles[0].enabled, true);
        assert.deepEqual(paused.pausedSites, ['localhost']);
        if (popup) await popup.evaluate('document.querySelector("#enable-site").click()');
        else await saveState(dashboard, browser.origin, { pausedSites: [] });
        await expectColor(website, colors.domain);
      } finally {
        await popup?.close();
        await saveState(dashboard, browser.origin, { profiles, enabled, pausedSites: [] });
      }
    });

    await suite.test('edits and previews appearance and validated CSS in the dashboard', async () => {
      await checkEditors(dashboard, browser.origin, {
        read: () => readState(dashboard, browser.origin),
        save: patch => saveState(dashboard, browser.origin, patch),
      });
    });

    await suite.test('applies individual Dashboard panel glass and an optional opaque fill', async () => {
      const { ui } = await readState(dashboard, browser.origin);
      await dashboard.activate();
      try {
        await saveState(dashboard, browser.origin, { ui: { dashboard: {
          ...ui.dashboard,
          background: { mode: 'image', wallpaper: 'frutiger-aero' },
          colors: { ...ui.dashboard.colors, panel: '#17384a', text: '#e8f7ff' },
          glass: { finish: 'aero', surfaceOpacity: 75 },
          syncSurfaces: false,
          surfaces: {
            panel: { surfaceOpacity: 15, backdrop: 12, border: { radius: 7 } },
            preview: { surfaceOpacity: 30, backdrop: 5 },
          },
        } } });
        await dashboard.navigate(browser.origin + '/ui/dashboard.html#appearance');
        await waitFor('wallpaper and settings panels', () => dashboard.evaluate(
          'Boolean(document.querySelector("body > [data-as-ui-layer]") && document.querySelector(".editor-group"))',
        ));
        assert.match(await computedStyle(dashboard, '.editor-group', 'backdrop-filter'), /blur\(12px\)/);
        assert.equal(await computedStyle(dashboard, '.editor-group', 'border-radius'), '7px');
        assert.match(await computedStyle(dashboard, '.appearance-preview-card', 'backdrop-filter'), /blur\(5px\)/);
        assert.notEqual(await computedStyle(dashboard, '.editor-group', 'background-color'), 'rgb(23, 56, 74)');
        assert.equal(await computedStyle(dashboard, '.editor-group > summary', 'color'), 'rgb(232, 247, 255)');
        assert.equal(await computedStyle(dashboard, 'body > [data-as-ui-layer]', 'content', '::after'), 'none');
        assert.equal(await dashboard.evaluate('document.querySelector(".breadcrumb > span").textContent'), 'Dashboard');
        const { ui: styled } = await readState(dashboard, browser.origin);
        await saveState(dashboard, browser.origin, { ui: { dashboard: {
          ...styled.dashboard, background: { ...styled.dashboard.background, opaqueDashboardPanels: true },
        } } });
        await waitFor('Dashboard to honor opaque panels', async () =>
          (await computedStyle(dashboard, '.editor-group', 'background-color')) === 'rgb(23, 56, 74)');
        assert.equal(await computedStyle(dashboard, '.editor-group', 'backdrop-filter'), 'none');
      } finally {
        await saveState(dashboard, browser.origin, { ui });
      }
    });

    await suite.test('previews solid and glass highlighters behind text while preserving thumbnails', async () => {
      const profile = { ...siteProfile, appearanceEnabled: true, appearance: { typography: { textOutline: 'dark' } } };
      const activeHighlight = 'appearance-studio-text';
      const paragraph = '#readable-fixture';
      const lengths = `(() => {
        const text = document.querySelector('${paragraph}');
        const range = document.createRange();
        range.selectNodeContents(text.firstChild);
        return [...range.getClientRects()].map(rect => [rect.width, rect.height]);
      })()`;
      const paint = (page, selector, name) => page.evaluate(`(() => {
        const element = document.querySelector(${JSON.stringify(selector)});
        if (!element) return null;
        const highlightName = ${name};
        if (CSS.highlights) {
          if (!CSS.highlights.get(highlightName)?.size) return null;
          return getComputedStyle(element, '::highlight(' + highlightName + ')').backgroundColor;
        }
        const style = getComputedStyle(element);
        return style.textDecorationLine === 'underline' ? style.textDecorationColor : null;
      })()`);
      const selectReadability = value => dashboard.evaluate(`(() => {
        const labels = [...document.querySelectorAll('.editor-field')];
        const control = labels.find(label => label.firstElementChild.textContent === 'Text readability').querySelector('select');
        control.closest('details').open = true;
        const previous = control.value;
        control.value = ${JSON.stringify(value)};
        control.dispatchEvent(new Event('change', { bubbles: true }));
        return previous;
      })()`);

      try {
        await saveState(dashboard, browser.origin, { profiles: [profile] });
        await website.evaluate(`(() => {
          const text = document.createElement('p');
          text.id = 'readable-fixture';
          text.style.width = '11em';
          text.textContent = 'Readable text should follow every wrapped line and remain selectable on a busy wallpaper.';
          document.body.prepend(text);
          window.readableFixtureNode = text.firstChild;
          const image = document.createElement('img');
          image.id = 'readable-image';
          image.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
          image.style.cssText = 'width:88px;height:58px;display:block;background-color:#c12d75';
          document.body.prepend(image);
          window.readableFixtureImage = image;
        })()`);
        const before = await website.evaluate(lengths);
        assert.ok(before.length > 1);
        await dashboard.navigate(browser.origin + '/ui/dashboard.html#appearance?profile=' + profile.id);
        await waitFor('text readability control', () => dashboard.evaluate(`
          [...document.querySelectorAll('.editor-field')].some(label => label.firstElementChild.textContent === 'Text readability')
        `));
        assert.equal(await selectReadability('background-light'), 'outline-dark');
        await waitFor('solid background in the live preview', async () => (
          await paint(dashboard, '.editor-sample-panel p', "document.querySelector('.editor-sample').id + '-text'")
        ) === 'rgb(255, 255, 255)');
        await dashboard.evaluate(`[...document.querySelectorAll('.editor-page button')]
          .find(button => button.textContent.trim() === 'Save changes').click()`);
        await waitFor('solid background applied to website text', async () =>
          (await paint(website, paragraph, JSON.stringify(activeHighlight))) === 'rgb(255, 255, 255)');
        assert.deepEqual(await website.evaluate(lengths), before);
        assert.equal(await website.evaluate(`window.readableFixtureNode === document.querySelector('${paragraph}').firstChild`), true);
        assert.ok(await website.evaluate(`!CSS.highlights || [...CSS.highlights.get('${activeHighlight}')].every(range =>
          !range.intersectsNode(window.readableFixtureImage) && range.startContainer.nodeType === Node.TEXT_NODE)`));
        await website.evaluate(`(() => {
          const range = document.createRange();
          range.setStart(window.readableFixtureNode, 0);
          range.setEnd(window.readableFixtureNode, 13);
          const selection = getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          const late = document.createElement('p');
          late.id = 'readable-late';
          late.textContent = 'Content added without a navigation.';
          document.body.append(late);
        })()`);
        assert.equal(await website.evaluate('getSelection().toString()'), 'Readable text');
        await waitFor('late-added text joins the highlight', () => website.evaluate(`!CSS.highlights
          || [...CSS.highlights.get('${activeHighlight}')].some(range => range.intersectsNode(document.querySelector('#readable-late').firstChild))`));
        await saveState(dashboard, browser.origin, { profiles: [{ ...profile, appearance: {
          typography: { textReadability: 'background-dark' },
        } }] });
        await waitFor('dark text background', async () =>
          (await paint(website, paragraph, JSON.stringify(activeHighlight))) === 'rgb(0, 0, 0)');
        await saveState(dashboard, browser.origin, { profiles: [{ ...profile, appearance: {
          typography: {
            textReadability: 'background-light', textHighlight: { color: '#9adcff', opacity: 52, radius: 6, blur: 9, glass: 65 },
            textShadow: { enabled: true, color: '#233146', x: 2, y: 3, blur: 4, opacity: 70 },
          },
        } }] });
        const line = `${paragraph} > as-text-backing > as-text-line`;
        await waitFor('glass highlight boxes', () => website.evaluate(`document.querySelectorAll('${line}').length > 1`));
        assert.equal(await computedStyle(website, line, 'border-radius'), '6px');
        assert.match(await computedStyle(website, line, 'backdrop-filter'), /blur\(9px\)/);
        assert.match(await computedStyle(website, line, 'background-image'), /linear-gradient/);
        assert.equal(await computedStyle(website, line, 'background-color'), 'rgba(154, 220, 255, 0.52)');
        assert.equal(await computedStyle(website, line, 'pointer-events'), 'none');
        assert.match(await computedStyle(website, paragraph, 'text-shadow'), /2px 3px 4px/);
        assert.deepEqual(await website.evaluate(lengths), before);
        assert.equal(await website.evaluate('document.querySelector("#readable-image") === window.readableFixtureImage'), true);
      } finally {
        await saveState(dashboard, browser.origin, { profiles: [siteProfile] });
        await waitFor('text background clears with the profile', async () =>
          (await paint(website, paragraph, JSON.stringify(activeHighlight))) === null);
        await website.evaluate(`(() => {
          document.querySelector('${paragraph}')?.remove();
          document.querySelector('#readable-late')?.remove();
          document.querySelector('#readable-image')?.remove();
          delete window.readableFixtureNode;
          delete window.readableFixtureImage;
        })()`);
      }
    });

    await suite.test('reveals wallpaper through header and sidebar wrappers and corrects dark text contrast', async () => {
      const chrome = await browser.open(fixture.root + '/site-chrome');
      try {
        await chrome.evaluate(`(() => {
          document.body.innerHTML = \`<style>
            body { margin: 0; }
            #top-rail { height: 58px; }
            #top-fill { height: 100%; display: flex; gap: 16px; align-items: center; background: linear-gradient(#fff,#eee); }
            #side-rail { width: 182px; height: 400px; float: left; }
            #side-fill { height: 100%; display: grid; align-content: start; background: #fff; }
            #contrast-main { margin-inline-start: 182px; min-height: 650px; padding: 18px; }
            #native-dark { background: #101520; padding: 12px; }
            #native-light { background: #fff; padding: 12px; }
            #dark-copy, #light-copy { color: #0a0b0e; -webkit-text-fill-color: #0a0b0e; }
          </style>
          <div id="top-rail"><div id="top-fill"><a href="#a">Home</a><a href="#b">Browse</a><a href="#c">About</a></div></div>
          <div id="side-rail"><div id="side-fill"><a href="#d">Inbox</a><a href="#e">Archive</a><a href="#f">Favorites</a></div></div>
          <main id="contrast-main">
            <div id="native-dark"><span id="dark-copy">Hard-coded dark text</span></div>
            <div id="native-light"><span id="light-copy">Dark text on light paint</span></div>
          </main>\`;
        })()`);
        const appearance = {
          scheme: 'dark', colors: { background: '#151c29', text: '#ebf4ff' },
          background: { mode: 'image', wallpaper: 'frutiger-aero' },
          syncSurfaces: false, glass: { finish: 'off' },
          surfaces: {
            nav: { surfaceOpacity: 25, backdrop: 7, color: '#162c4a' },
            sidebar: { surfaceOpacity: 35, backdrop: 11, color: '#162c4a' },
          },
        };
        await saveState(dashboard, browser.origin, { profiles: [{ ...siteProfile, appearanceEnabled: true, appearance }] });
        await waitFor('header and sidebar glass', async () =>
          (await computedStyle(chrome, '#top-rail', 'backdrop-filter')).includes('blur(7px)')
          && (await computedStyle(chrome, '#side-rail', 'backdrop-filter')).includes('blur(11px)'));
        assert.equal(await computedStyle(chrome, '#top-fill', 'background-image'), 'none');
        assert.equal(await computedStyle(chrome, '#side-fill', 'background-color'), 'rgba(0, 0, 0, 0)');
        assert.equal(await computedStyle(chrome, '#dark-copy', '-webkit-text-fill-color'), 'rgb(235, 244, 255)');
        assert.equal(await computedStyle(chrome, '#light-copy', '-webkit-text-fill-color'), 'rgb(10, 11, 14)');
        await saveState(dashboard, browser.origin, { profiles: [siteProfile] });
        await waitFor('native header and text paint returns', async () =>
          (await computedStyle(chrome, '#top-fill', 'background-image')).startsWith('linear-gradient')
          && (await computedStyle(chrome, '#dark-copy', '-webkit-text-fill-color')) === 'rgb(10, 11, 14)');
      } finally {
        await saveState(dashboard, browser.origin, { profiles: [siteProfile] });
        await chrome.close();
      }
    });

    await suite.test('applies a daily preset, schedules the browser alarm, and expires a dashboard override', async () => {
      await dashboard.activate();
      const { ui } = await readState(dashboard, browser.origin);
      const theme = (id, accent) => ({ id, name: id, appearance: { ...ui.dashboard, colors: { ...ui.dashboard.colors, accent } } });
      const startingProfile = { ...siteProfile, appearanceEnabled: true, appearance: ui.dashboard };
      const daily = { mode: 'scheduled', entries: [{ time: '00:00', themeId: 'daily-fixture' }] };
      const { themes } = await readState(dashboard, browser.origin);
      await saveState(dashboard, browser.origin, {
        themes: [...themes, theme('daily-fixture', '#236688'), theme('override-fixture', '#a12270')],
        profiles: [{ ...startingProfile, schedule: daily }],
        ui: { dashboardSchedule: daily },
      });
      const accent = 'getComputedStyle(document.documentElement).getPropertyValue("--as-accent").trim()';
      await waitFor('scheduled website preset', async () => (await website.evaluate(accent)) === '#236688');
      const alarm = await waitFor('next daily website alarm', () => dashboard.evaluate(`${webext}.alarms.get("appearance-studio-theme-switch")`));
      assert.ok(alarm.scheduledTime > Date.now());
      await dashboard.evaluate(moduleCall(browser.origin, '/core/state.js',
        `module.saveState(state => ({ ui: { dashboardSchedule: { ...state.ui.dashboardSchedule,
          override: { themeId: "override-fixture", until: Date.now() + 1750 },
        } }}))`));
      await waitFor('temporary dashboard override', async () => (await dashboard.evaluate(accent)) === '#a12270');
      await waitFor('dashboard override expiry', async () => (await dashboard.evaluate(accent)) === '#236688');
      await saveState(dashboard, browser.origin, { profiles: [siteProfile] });
    });

    if (kind === 'chromium') {
      await suite.test('switches site and extension presets on device scheme changes', async () => {
        const { themes, ui } = await readState(dashboard, browser.origin);
        const device = { mode: 'system', light: 'daily-fixture', dark: 'override-fixture' };
        const accent = 'getComputedStyle(document.documentElement).getPropertyValue("--as-accent").trim()';
        assert.ok(themes.some(theme => theme.id === device.light));
        await dashboard.emulateColorScheme('light');
        await website.emulateColorScheme('light');
        await saveState(dashboard, browser.origin, { profiles: [{ ...siteProfile, appearanceEnabled: true, schedule: device }],
          ui: { dashboardSchedule: device } });
        await waitFor('light website', async () => (await website.evaluate(accent)) === '#236688');
        await waitFor('light dashboard', async () => (await dashboard.evaluate(accent)) === '#236688');
        await website.activate();
        await website.emulateColorScheme('dark');
        assert.equal(await website.evaluate("matchMedia('(prefers-color-scheme: dark)').matches"), true);
        await waitFor('dark website', async () => (await website.evaluate(accent)) === '#a12270');
        await dashboard.activate();
        await dashboard.emulateColorScheme('dark');
        assert.equal(await dashboard.evaluate("matchMedia('(prefers-color-scheme: dark)').matches"), true);
        await waitFor('dark dashboard', async () => (await dashboard.evaluate(accent)) === '#a12270');
        await dashboard.emulateColorScheme('');
        await website.emulateColorScheme('');
        await saveState(dashboard, browser.origin, { profiles: [siteProfile], ui: { ...ui, dashboardSchedule: { mode: 'manual' } } });
      });
    }

    await suite.test('resets profiles, local wallpaper, grants and appearance', async () => {
      if (!(await permissions()).origins.includes(hosts[0])) await grant(browser, dashboard);
      await expectColor(website, colors.domain);
      await dashboard.evaluate(moduleCall(browser.origin, '/core/state.js', 'module.resetState()'));
      const state = await readState(dashboard, browser.origin);
      assert.equal(state.profiles.length, 0);
      assert.equal(state.ui.syncPopup, true);
      assert.deepEqual((await permissions()).origins ?? [], []);
      assert.equal(await dashboard.evaluate(moduleCall(browser.origin, '/core/assets.js',
        `module.getAsset(${JSON.stringify(imageId)})`)), null);
      await expectColor(website, colors.original);
    });
  });
}

if (matrix !== 'firefox') {
  test('chromium applies a gallery theme to website selections and an all-sites profile', async (suite) => {
    const browser = await install('chromium');
    suite.after(() => browser.close());
    const dashboard = await browser.open(browser.origin + '/ui/dashboard.html#themes');
    const selected = { id: 'selected-site', name: 'Selected site', kind: 'url-prefix', pattern: 'http://localhost/' };
    const other = { ...selected, id: 'other-site', name: 'Other site', pattern: 'http://127.0.0.1/' };
    await saveState(dashboard, browser.origin, { profiles: [selected, other] });
    assert.equal(await browser.grantHost(dashboard, hosts), true);
    const preview = '[data-theme-id="bundled-frutiger-aero"]';
    const action = name => dashboard.evaluate(`(() => {
      const button = [...document.querySelectorAll('#modal button')].find(node => node.textContent.includes(${JSON.stringify(name)}));
      if (!button) throw new Error('Missing theme action');
      button.click();
    })()`, true);
    await dashboard.click(preview);
    await action('Select websites');
    const check = '#modal input[type="checkbox"]';
    await dashboard.click(check);
    await action('Apply to selected websites');
    await waitFor('theme saved to selected profile', async () =>
      (await readState(dashboard, browser.origin)).profiles[0].appearance.background.wallpaper === 'frutiger-aero');
    assert.equal((await readState(dashboard, browser.origin)).profiles[1].appearance.background.wallpaper, null);

    assert.equal(await browser.grantHost(dashboard, ['http://*/*', 'https://*/*']), true);
    await dashboard.click(preview);
    await action('Apply to all websites');
    await waitFor('global theme saved', async () =>
      (await readState(dashboard, browser.origin)).profiles.some(profile => profile.kind === 'global' && profile.enabled));
    assert.ok((await readState(dashboard, browser.origin)).profiles.every(profile => profile.appearance.background.wallpaper === 'frutiger-aero'));
  });

  test('chromium replaces website styles on open DuckDuckGo and Codex tabs during an extension reload', async (suite) => {
    const fixture = await startFixture();
    suite.after(() => { fixture.server.closeAllConnections(); fixture.server.close(); });
    const [duckHost, chatHost] = ['duckduckgo.com', 'chatgpt.com'];
    const browser = await install('chromium', undefined, [duckHost, chatHost]);
    suite.after(() => browser.close());
    const dashboardUrl = browser.origin + '/ui/dashboard.html';
    const dashboard = await browser.open(dashboardUrl);
    const port = new URL(fixture.root).port;
    const duck = await browser.open(`http://${duckHost}:${port}/duckduckgo`);
    const chat = await browser.open(`http://${chatHost}:${port}/codex`);

    // Reproduce the unmarked theme and wallpaper left by earlier installed versions.
    await duck.evaluate(`(() => {
      window.nativeSheet = new CSSStyleSheet();
      window.nativeSheet.replaceSync('main { outline-color: teal; }');
      const orphan = new CSSStyleSheet();
      orphan.replaceSync('html { --as-accent: red !important; --as-panel-ink: black !important; --as-font: sans-serif !important; --as-padding: 10px !important; } [data-as-background="website"]::after { content: "legacy glass" !important; }');
      document.adoptedStyleSheets = [window.nativeSheet, orphan];
      const layer = document.createElement('div');
      layer.dataset.asBackground = 'website';
      layer.inert = true;
      layer.setAttribute('aria-hidden', 'true');
      document.body.prepend(layer);
      window.orphanLayer = layer;
    })()`);
    const wallpaper = '[data-as-background="website"]';
    assert.equal(await computedStyle(duck, wallpaper, 'content', '::after'), '"legacy glass"');
    const appearance = {
      background: { mode: 'gradient' }, syncSurfaces: false,
      glass: { finish: 'aero', blur: 28, backdrop: 9, surfaceOpacity: 100 },
    };
    await saveState(dashboard, browser.origin, { profiles: [
      { id: 'duck-fixture', kind: 'domain', pattern: duckHost, appearance: {
        ...appearance, colors: { panel: '#4c6f8a' },
        surfaces: { card: { color: '#184042' }, button: { color: '#a34d24' } },
      }, css: 'h1 { letter-spacing: 1px; }' },
      { id: 'codex-fixture', kind: 'domain', pattern: chatHost, appearance: {
        ...appearance, colors: { text: '#f8f4ff' }, surfaces: {
          sidebar: { color: '#282469' }, nav: { color: '#593d64' }, composer: { color: '#2a6248' },
          assistant: { color: '#273748' }, user: { color: '#3670ad' },
        },
      } },
    ] });
    const origins = [duckHost, chatHost].map(host => `http://${host}/*`);
    assert.equal(await browser.grantHost(dashboard, origins), true);

    const firstCard = '[data-testid^="cta-cards-"] > li:first-child';
    const assistant = '[data-markdown-text-style="assistant-message"]';
    await waitFor('both website profiles', async () =>
      (await computedStyle(duck, firstCard, 'background-color')) === 'rgb(24, 64, 66)'
      && (await computedStyle(chat, assistant, 'background-color')) === 'rgb(39, 55, 72)');
    assert.equal(await duck.evaluate('window.orphanLayer.isConnected'), false);
    assert.equal(await duck.evaluate('document.adoptedStyleSheets.length'), 3);
    await duck.evaluate(`window.previousWallpaper = document.querySelector(${JSON.stringify(wallpaper)})`);
    await chat.evaluate(`window.previousWallpaper = document.querySelector(${JSON.stringify(wallpaper)})`);

    await browser.reloadExtension();
    for (const page of [duck, chat]) {
      await waitFor('wallpaper replacement on the existing page', () => page.evaluate(`Boolean(
        window.previousWallpaper && !window.previousWallpaper.isConnected &&
        document.querySelectorAll(${JSON.stringify(wallpaper)}).length === 1
      )`));
      assert.equal(await computedStyle(page, wallpaper, 'content', '::after'), 'none');
      assert.equal(await computedStyle(page, 'main', 'background-image'), 'none');
    }

    assert.equal(await duck.evaluate('document.adoptedStyleSheets.length'), 3);
    assert.equal(await computedStyle(duck, firstCard, 'background-color'), 'rgb(24, 64, 66)');
    assert.equal(await computedStyle(duck, '[data-testid^="cta-cards-"] > li:last-child', 'background-color'), 'rgb(24, 64, 66)');
    assert.equal(await computedStyle(duck, '[data-testid^="cta-cards-"] > li:last-child a', 'background-color'), 'rgb(163, 77, 36)');
    assert.equal(await computedStyle(duck, '[class*="__chatModeNotice"]', 'background-color'), 'rgb(76, 111, 138)');
    assert.equal(await computedStyle(duck, 'main', 'background-color'), 'rgba(0, 0, 0, 0)');
    assert.equal(await computedStyle(chat, '[data-sidebar-navigation-root]', 'background-color'), 'rgb(40, 36, 105)');
    assert.equal(await computedStyle(chat, '[data-app-shell-titlebar]', 'background-color'), 'rgb(89, 61, 100)');
    assert.equal(await computedStyle(chat, assistant, 'background-color'), 'rgb(39, 55, 72)');
    assert.equal(await computedStyle(chat, assistant + ' p', 'color'), 'rgb(248, 244, 255)');
    assert.equal(await computedStyle(chat, '[data-composer-radius-variant]', 'background-color'), 'rgb(42, 98, 72)');
    assert.match(await computedStyle(chat, '[data-composer-radius-variant]', 'filter', '::before'), /blur\(28px\)/);
    assert.equal(await computedStyle(chat, '[data-composer-body]', 'background-color'), 'rgba(0, 0, 0, 0)');
    assert.equal(await computedStyle(chat, '[data-composer-body]', 'backdrop-filter'), 'none');
    assert.equal(await computedStyle(chat, '[data-app-shell-fade]', 'background-image'), 'none');
    assert.equal(await computedStyle(chat, '.composer-backdrop', 'background-image', '::before'), 'none');
    await chat.click('#codex-prompt');
    assert.equal(await chat.evaluate('document.activeElement.id'), 'codex-prompt');

    const reloaded = await browser.open(dashboardUrl);
    assert.deepEqual((await readState(reloaded, browser.origin)).profiles.map(({ id }) => id), ['duck-fixture', 'codex-fixture']);
    assert.deepEqual((await reloaded.evaluate('chrome.permissions.getAll()')).origins.sort(), origins.sort());
    await saveState(reloaded, browser.origin, { enabled: false });
    await waitFor('unmodified site styles restored', () => duck.evaluate(
      `!document.querySelector(${JSON.stringify(wallpaper)}) && document.adoptedStyleSheets.length === 1 &&
        document.adoptedStyleSheets[0] === window.nativeSheet`,
    ));
  });

  test('chromium loads the extension source folder without a build', async (suite) => {
    const source = fileURLToPath(new URL('../../extension/', import.meta.url));
    const browser = await install('chromium', source);
    suite.after(() => browser.close());
    const dashboard = await browser.open(browser.origin + '/ui/dashboard.html');
    await waitFor('source dashboard', () => dashboard.evaluate('Boolean(document.querySelector(".hero h1"))'));
    assert.equal(await dashboard.evaluate('chrome.runtime.getManifest().action.default_popup'), 'ui/popup.html');
  });

  test('chromium retains a profile and its image after a browser process restart', async () => {
    const profile = await mkdtemp(join(tmpdir(), 'appearance-studio-restart-'));
    const launch = () => startChromium({
      binary: process.env.CHROMIUM_BIN || '/usr/bin/chromium',
      profile,
      extensionDir: join(dist, 'chromium'),
      sandbox: process.env.STUDIO_CHROMIUM_NO_SANDBOX !== '1',
    });
    let browser;
    try {
      browser = await launch();
      const original = await browser.open(browser.origin + '/ui/dashboard.html');
      const image = await original.evaluate(moduleCall(browser.origin, '/core/assets.js', `(async () => {
        const canvas = new OffscreenCanvas(8, 8);
        canvas.getContext("2d").fillRect(0, 0, 8, 8);
        return module.storeImage(await canvas.convertToBlob({type:"image/png"}));
      })()`));
      const stored = {
        id: 'restart-fixture', name: 'Restart fixture', kind: 'domain', pattern: 'localhost', enabled: false,
        appearance: { background: { mode: 'image', image } },
      };
      await saveState(original, browser.origin, { profiles: [stored] });
      await browser.close();
      browser = null;

      browser = await launch();
      const restored = await browser.open(browser.origin + '/ui/dashboard.html');
      const { profiles } = await readState(restored, browser.origin);
      assert.equal(profiles[0].name, stored.name);
      assert.equal(profiles[0].appearance.background.image, image);
      assert.match(await restored.evaluate(moduleCall(browser.origin, '/core/assets.js',
        `module.readAssetURL(${JSON.stringify(image)})`)), /^data:image\/(png|webp);base64,/);
    } finally {
      await browser?.close();
      await rm(profile, { recursive: true, force: true });
    }
  });
}
