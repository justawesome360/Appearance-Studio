import { chatGPTStyles, chatGPTSurfaces, isChatGPT } from './chatgpt.js';
import { duckDuckGoStyles, duckDuckGoSurfaces, isDuckDuckGo } from './duckduckgo.js';

const content = ':where(main, [role="main"])';
const canvas = ':is(main, [role="main"], [data-surface="canvas"])';
const panelOnly = `:not(${canvas}, :has(${canvas}))`;

const genericSurfaces = Object.freeze({
  nav: 'header > nav',
  sidebar: 'body > aside, main > aside',
  card: `${content} :is(article, [role="article"], .card, .tile, [data-surface="card"], [data-surface="tile"], [data-testid$="-card"], [data-testid$="-tile"])${panelOnly}`,
  panel: `${content} :is(.panel, [data-surface="panel"])${panelOnly}`,
  button: 'main button',
  input: 'main input:not([type="hidden"]), main textarea, main select',
  dialog: 'dialog[open], [role="dialog"]',
  menu: '[role="menu"]',
  code: 'main pre',
  tooltip: '[role="tooltip"]',
});

export function adapterFor(url) {
  if (isChatGPT(url)) return 'chatgpt';
  if (isDuckDuckGo(url)) return 'duckduckgo';
  return 'website';
}

export function surfacesFor(url) {
  switch (adapterFor(url)) {
    case 'chatgpt': return chatGPTSurfaces;
    case 'duckduckgo': return duckDuckGoSurfaces;
    default: return genericSurfaces;
  }
}

export function adapterStyles(url, hasWallpaper, customConversation) {
  switch (adapterFor(url)) {
    case 'chatgpt': return chatGPTStyles(hasWallpaper, customConversation);
    case 'duckduckgo': return duckDuckGoStyles(hasWallpaper);
    default: return '';
  }
}
