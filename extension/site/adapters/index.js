import { chatGPTSurfaces, isChatGPT } from './chatgpt.js';

const genericSurfaces = Object.freeze({
  main: 'body',
  conversation: 'main',
  nav: 'header > nav',
  sidebar: 'body > aside, main > aside',
  card: 'main article',
  panel: 'main > section',
  button: 'main button',
  input: 'main input:not([type="hidden"]), main textarea, main select',
  dialog: 'dialog[open], [role="dialog"]',
  menu: '[role="menu"]',
  code: 'main pre',
  tooltip: '[role="tooltip"]',
});

export function adapterFor(url) {
  return isChatGPT(url) ? 'chatgpt' : 'website';
}

export function surfacesFor(url) {
  return isChatGPT(url) ? chatGPTSurfaces : genericSurfaces;
}
