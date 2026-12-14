import { chatGPTStyles, chatGPTSurfaces, isChatGPT } from './chatgpt.js';
import { duckDuckGoStyles, duckDuckGoSurfaces, isDuckDuckGo } from './duckduckgo.js';
import { googleTranslateStyles, isGoogleTranslate, translateSurfaces } from './google-translate.js';

const content = ':where(main, [role="main"])';
const canvas = ':is(main, [role="main"], [data-surface="canvas"], [data-as-page-canvas])';
const panelOnly = `:not(${canvas}, :has(${canvas}))`;

const genericSurfaces = Object.freeze({
  nav: 'header > nav',
  sidebar: 'body > aside, main > aside, [role="complementary"]',
  card: `${content} :is(article, [role="article"], .card, .tile, [data-surface="card"], [data-surface="tile"], [data-testid$="-card"], [data-testid$="-tile"])${panelOnly}`,
  panel: `${content} :is(.panel, [data-surface="panel"])${panelOnly}`,
  button: `${content} button`,
  input: `${content} :is(input:not([type="hidden"]), textarea, select)`,
  dialog: 'dialog[open], [role="dialog"]',
  menu: '[role="menu"]',
  code: 'main pre',
  tooltip: '[role="tooltip"]',
});

export const discoveredSurfaces = Object.freeze({
  card: '[data-as-found-surface="card"]',
  panel: '[data-as-found-surface="panel"]',
  composer: '[data-as-found-surface="composer"]',
  nav: '[data-as-found-surface="nav"]',
});

export function adapterFor(url) {
  if (isChatGPT(url)) return 'chatgpt';
  if (isDuckDuckGo(url)) return 'duckduckgo';
  if (isGoogleTranslate(url)) return 'google-translate';
  return 'website';
}

export function surfacesFor(url) {
  switch (adapterFor(url)) {
    case 'chatgpt': return chatGPTSurfaces;
    case 'duckduckgo': return duckDuckGoSurfaces;
    case 'google-translate': return translateSurfaces;
    default: return genericSurfaces;
  }
}

export function adapterStyles(url, hasWallpaper, customConversation) {
  switch (adapterFor(url)) {
    case 'chatgpt': return chatGPTStyles(hasWallpaper, customConversation);
    case 'duckduckgo': return duckDuckGoStyles(hasWallpaper);
    case 'google-translate': return googleTranslateStyles(hasWallpaper);
    default: return '';
  }
}
