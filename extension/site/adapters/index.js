import { chatGPTStyles, chatGPTSurfaces, isChatGPT } from './chatgpt.js';
import { duckDuckGoStyles, duckDuckGoSurfaces, isDuckDuckGo } from './duckduckgo.js';

const genericSurfaces = Object.freeze({
  nav: 'header > nav',
  sidebar: 'body > aside, main > aside',
  card: 'main :is(article, .card, [data-surface="card"])',
  panel: 'main :is(.panel, [data-surface="panel"])',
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
