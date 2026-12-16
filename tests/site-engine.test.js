import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeAppearance } from '../extension/core/appearance.js';
import { adapterFor, surfacesFor } from '../extension/site/adapters/index.js';
import {
  createProfile, matchPattern, matchProfiles, normalizeProfiles, normalizeRule,
  permissionOrigins, safeSelector, websiteURL,
} from '../extension/site/profiles.js';
import { renderWebsite, selectionFor } from '../extension/site/render.js';

test('profiles match HTTP sites with hostname boundaries and literal page rules', () => {
  const site = normalizeRule({ kind: 'domain', pattern: 'EXAMPLE.com' });
  const subtree = normalizeRule({ kind: 'subdomains', pattern: 'example.com' });
  const exact = normalizeRule({ kind: 'url', pattern: 'https://example.com/report?q=1' });
  const prefix = normalizeRule({ kind: 'url-prefix', pattern: 'https://example.com/report/' });
  assert.equal(matchPattern(site, 'https://example.com.:443/report'), true);
  assert.equal(matchPattern(site, 'https://sub.example.com/report'), false);
  assert.equal(matchPattern(subtree, 'http://sub.example.com/'), true);
  assert.equal(matchPattern(subtree, 'https://notexample.com/'), false);
  assert.equal(matchPattern(subtree, 'https://example.com.unrelated.net/'), false);
  assert.equal(matchPattern(exact, 'https://example.com/report?q=1#anchor'), true);
  assert.equal(matchPattern(exact, 'https://example.com/report?q=2'), false);
  assert.equal(matchPattern(prefix, 'https://example.com/report/item'), true);
  assert.equal(matchPattern(prefix, 'https://example.com/reports/item'), false);
  assert.equal(matchPattern(prefix, 'https://example.com:8443/report/item'), false);
  assert.equal(matchPattern({ kind: 'global' }, 'file:///tmp/file'), false);
  assert.equal(websiteURL('https://account:secret@example.com'), null);
});

test('specificity, exclusions, disable state and same-scope order compose deterministically', () => {
  const profiles = [
    createProfile({ id: 'exact', kind: 'url', pattern: 'https://chatgpt.com/c/123' }),
    createProfile({ id: 'firstDomain', kind: 'domain', pattern: 'chatgpt.com' }),
    createProfile({ id: 'global', kind: 'global' }),
    createProfile({ id: 'sub', kind: 'subdomains', pattern: 'chatgpt.com' }),
    createProfile({ id: 'laterDomain', kind: 'domain', pattern: 'chatgpt.com' }),
    createProfile({ id: 'prefix', kind: 'url-prefix', pattern: 'https://chatgpt.com/c/' }),
    createProfile({ id: 'paused', kind: 'domain', pattern: 'chatgpt.com', enabled: false }),
    createProfile({ id: 'excluded', kind: 'global', exclusions: [{ kind: 'domain', pattern: 'chatgpt.com' }] }),
  ];
  assert.deepEqual(matchProfiles(profiles, 'https://chatgpt.com/c/123').map(profile => profile.id), [
    'global', 'sub', 'firstDomain', 'laterDomain', 'prefix', 'exact',
  ]);
  assert.deepEqual(matchProfiles(profiles, 'https://example.org/').map(profile => profile.id), ['global', 'excluded']);
  const state = { enabled: true, pausedSites: ['chatgpt.com'], profiles };
  assert.equal(selectionFor(state, new URL('https://chatgpt.com./c/123'), false).active.length, 0);
  assert.ok(selectionFor(state, new URL('https://example.org/'), false).active.some(profile => profile.id === 'global'));
});

test('permission origins are scoped to the chosen domain or URL scheme', () => {
  assert.deepEqual(permissionOrigins({ kind: 'domain', pattern: 'example.com' }), [
    'http://example.com/*', 'https://example.com/*',
  ]);
  assert.deepEqual(permissionOrigins({ kind: 'subdomains', pattern: 'example.com' }), [
    'http://*.example.com/*', 'https://*.example.com/*',
  ]);
  assert.deepEqual(permissionOrigins({ kind: 'url-prefix', pattern: 'http://localhost:1234/demo' }), ['http://localhost/*']);
  assert.deepEqual(permissionOrigins({ kind: 'global' }), ['http://*/*', 'https://*/*']);
  assert.deepEqual(permissionOrigins({ kind: 'domain', pattern: '*.com' }), []);
});

test('selector validation rejects selectors that could escape generated rules', () => {
  assert.equal(safeSelector('body  > main:nth-of-type(2) > .card#primary'), 'body > main:nth-of-type(2) > .card#primary');
  for (const selector of [
    'main, h1', 'p{color:red}', '[data-key="secret"]', 'main > > p',
    'a:visited', '#app\\31', 'div/**/article', 'a:has(input)', 'a>p;', 'x'.repeat(721),
  ]) assert.equal(safeSelector(selector), '', selector);
  const copies = normalizeProfiles([{ id: 'a', elements: [{ selector: 'div{color:red}' }] }, { id: 'a' }]);
  assert.equal(copies[0].elements.length, 0);
  assert.notEqual(copies[0].id, copies[1].id);
  assert.ok(createProfile().id);
});

test('ChatGPT surfaces are isolated from general website selectors', () => {
  const chat = new URL('https://chatgpt.com/c/fixture');
  const unrelated = new URL('https://chatgpt.com.other.net/');
  assert.equal(adapterFor(chat), 'chatgpt');
  assert.match(surfacesFor(chat).composer, /composer/);
  assert.match(surfacesFor(chat).user, /data-message-author-role/);
  assert.equal(adapterFor(unrelated), 'website');
  assert.equal(surfacesFor(unrelated).composer, undefined);
});

test('DuckDuckGo styles the desktop CTA cards and search notice only on its own domain', () => {
  const home = new URL('https://duckduckgo.com/');
  const unrelated = new URL('https://duckduckgo.com.other.net/');
  assert.equal(adapterFor(home), 'duckduckgo');
  assert.match(surfacesFor(home).card, /cta-cards-.*> li/);
  assert.match(surfacesFor(home).panel, /chatModeNotice/);
  assert.equal(adapterFor(unrelated), 'website');
  assert.doesNotMatch(surfacesFor(unrelated).card, /cta-cards/);
  assert.equal(surfacesFor(unrelated).conversation, undefined);
});

test('website glass synchronizes bounded surfaces and keeps the original background layer empty', async () => {
  const url = new URL('https://chatgpt.com/c/fixture');
  const profile = createProfile({ kind: 'domain', pattern: 'chatgpt.com', appearance: {
    glass: { finish: 'aero' },
  } });
  const state = { enabled: true, profiles: [profile], themes: [] };
  const original = await renderWebsite(state, url, false);
  assert.equal(original.hasBackground, false);
  assert.doesNotMatch(original.css, /:is\(#thread, main\[role="main"\], main\)\{/);
  profile.appearance = normalizeAppearance({
    ...profile.appearance,
    background: { mode: 'gradient' },
  });
  const wallpaper = await renderWebsite(state, url, false);
  assert.equal(wallpaper.hasBackground, true);
  assert.doesNotMatch(wallpaper.css, /\[data-as-background="website"\]\)::after/);
  profile.appearance.background.glassOverlay = true;
  const optedIn = await renderWebsite(state, url, false);
  assert.match(optedIn.css, /\[data-as-background="website"\]\)::after/);
});

test('rendering layers the highest appearance, element settings and validated profile CSS', async () => {
  const url = new URL('https://example.test/path');
  const global = createProfile({ id: 'global', kind: 'global', css: 'strong { color: red }' });
  const site = createProfile({
    id: 'site', kind: 'domain', pattern: 'example.test', css: 'strong { color: green }',
    appearance: { colors: { accent: '#061357' }, background: { mode: 'gradient' } },
    elements: [{ selector: 'main > article.special', appearance: { colors: { panel: '#fff600' } } }],
  });
  const unsafe = createProfile({
    id: 'page', kind: 'url', pattern: url.href, appearanceEnabled: false,
    css: 'a { background-image: url(https://example.test/should-not-load.png) }',
  });
  const state = { enabled: true, profiles: [site, unsafe, global], themes: [] };
  const selection = selectionFor(state, url, false);
  assert.deepEqual(selection.appearance, normalizeAppearance(site.appearance));
  const result = await renderWebsite(state, url, false);
  assert.equal(result.hasBackground, true);
  assert.match(result.css, /061357/);
  assert.match(result.css, /article\.special/);
  assert.match(result.css, /linear-gradient/);
  assert.match(result.customCss, /red[\s\S]*green/);
  assert.doesNotMatch(result.customCss, /should-not-load/);
  assert.equal(await renderWebsite({ ...state, enabled: false }, url, false), null);
});
