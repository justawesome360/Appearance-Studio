// The homepage uses CSS modules for its search component and data-testid
// attributes for its CTA cards. Match their stable names, without the build hash.
const home = ':is([data-testid="home-desktop"], [data-testid="home-minimal"])';
const cards = `${home} :is([data-testid^="cta-cards-"], [class*="cta-cards-module"][class*="__cards"]) > li`;
const search = ':is(#searchbox_homepage, #search_form, form[data-search-box="toggle"])';
const searchArea = `${home} [class*="inline-ai-search-box-module"][class*="__wrap"]`;
const searchNotice = `${home} [class*="search-toggle-box-module"][class*="__chatModeNotice"]`;
const resultsHeader = ':is(#header_wrapper, .header-wrap, header[data-testid="header"]):not(#header_wrapper *, .header-wrap *)';
const result = 'article[data-testid="result"], #links article, [data-testid="result"]:not(:has(article[data-testid="result"]), article[data-testid="result"] *)';
const related = '[data-testid="related-questions"], [data-testid="related-searches"]';

export const duckDuckGoSurfaces = Object.freeze({
  nav: resultsHeader,
  card: `${cards}, ${result}`,
  panel: `${searchNotice}, #searchbox-suggestions, ${related}, ${home} [class*="search-dropdown-module"][class*="__wrap"]`,
  composer: `${searchArea}, ${search}:not(${searchArea} *)`,
  sidebar: 'nav[data-testid="sidemenu"]',
  button: `${cards} > :is(a, button), ${cards} [data-testid^="cta-"][data-testid$="-button"], ${search} button, ${searchArea} button[role="radio"], [data-testid="aichat-button"]`,
  input: `${search} :is(textarea, input)[name="q"]`,
  dialog: 'dialog[open], [role="dialog"]',
  menu: '[role="menu"]',
});

export function isDuckDuckGo(url) {
  return ['duckduckgo.com', 'www.duckduckgo.com', 'start.duckduckgo.com'].includes(url.hostname.replace(/\.$/, ''));
}

export function duckDuckGoStyles(hasWallpaper) {
  const { card, panel, composer, sidebar } = duckDuckGoSurfaces;
  const queryWrap = `${search} [class*="search-toggle-box-module"][class*="__queryWrap"]:not([class*="__queryWrapOverLimit"])`;
  return `
    :is(${card}, ${panel}, ${composer}, ${sidebar}) {
      --ds-text-primary: var(--as-surface-ink, var(--as-text)) !important;
      --ds-surface-primary: var(--as-surface-fill, var(--as-panel)) !important;
      --ds-surface-secondary: var(--as-surface-fill, var(--as-panel)) !important;
      --ds-surface-tertiary: var(--as-surface-fill, var(--as-panel)) !important;
    }
    :is(${queryWrap}) { background-color: transparent !important; }
    ${resultsHeader} > :is(#header, .header__wrap) { background-color: transparent !important; }
    ${hasWallpaper ? `${home} { background-color: transparent !important; background-image: none !important; }` : ''}
  `;
}
