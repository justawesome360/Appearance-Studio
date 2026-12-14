const source = 'c-wiz[jsname="qIkIQe"]:has(textarea)';
const translation = 'c-wiz[jsname="e79Xi"] .QcsUad';

export const translateSurfaces = Object.freeze({
  nav: 'header[role="banner"]',
  panel: `${source}, ${translation}`,
  button: '[role="main"] button, [role="main"] [role="button"]',
  dialog: '[role="dialog"], dialog[open]',
  menu: '[role="menu"], [role="listbox"]',
  tooltip: '[role="tooltip"]',
});

export function isGoogleTranslate(url) {
  return url.hostname.replace(/\.$/, '') === 'translate.google.com';
}

export function googleTranslateStyles(hasWallpaper) {
  return `
    :is(${source}, ${translation}, ${translateSurfaces.nav}) {
      --gm3-sys-color-on-surface: var(--as-surface-ink) !important;
      --gm3-sys-color-on-surface-variant: var(--as-surface-ink) !important;
    }
    ${source} textarea { background-color: transparent !important; color: inherit !important; }
    ${hasWallpaper ? `
      [role="main"] .ccvoYb,
      [role="main"] .X4DQ0::after { background: transparent !important; }
    ` : ''}
  `;
}
