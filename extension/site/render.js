import { appearanceCSS, backgroundCSS, surfaceCSS, usesTextBackground } from '../core/appearance.js';
import { readAssetURL, readBundledURL } from '../core/assets.js';
import { backgroundMaterial } from '../core/background.js';
import { validateCSS } from '../core/css-security.js';
import { resolveAppearance } from '../core/schedule.js';
import { adapterFor, adapterStyles, discoveredSurfaces, surfacesFor } from './adapters/index.js';
import { matchProfiles, safeSelector } from './profiles.js';

const backdropSelector = '[data-as-background="website"]';
const canvasCSS = `
  :where([data-as-page-canvas~="fill"]){background-color:transparent!important}
  :where([data-as-page-canvas~="before"])::before,
  :where([data-as-page-canvas~="after"])::after{background-color:transparent!important}
`;
const maxGeneratedLength = 24_000_000;
const maxElementOverrides = 96;
const maxAssetLength = 18_000_000;

export function selectionFor(state, url, dark, preview) {
  const profiles = preview
    ? [...state.profiles.filter(profile => profile.id !== preview.id), preview]
    : state.profiles;
  const active = state.enabled ? matchProfiles(profiles, url.href) : [];
  const effective = active.findLast(profile => profile.appearanceEnabled);
  const appearance = effective
    ? resolveAppearance(effective.appearance, effective.schedule, state.themes, dark)
    : null;
  return { active, appearance, websiteLayout: effective?.websiteLayout ?? false };
}

function backgroundLayer(appearance) {
  return Boolean(appearance && (appearance.background.mode !== 'original'
    || backgroundMaterial(appearance)));
}

function generateStyles(elements, appearance, websiteLayout, url, discover, resources) {
  const websiteTextures = new Set();
  const options = { ...resources, important: true, websiteLayout, websiteTextures };
  const selectors = { ...surfacesFor(url) };
  const background = appearance?.background;
  const hasWallpaper = background && background.mode !== 'original';
  const pieces = [];
  if (appearance) {
    const customConversation = !appearance.syncSurfaces && Object.keys(appearance.surfaces.conversation ?? {}).length > 0;
    if (!customConversation) delete selectors.conversation;
    pieces.push(appearanceCSS(appearance, {
      ...options, root: 'html', surfaces: selectors, includeBackground: false,
      detectedSurfaces: discover ? discoveredSurfaces : undefined,
    }));
    pieces.push(adapterStyles(url, hasWallpaper, customConversation));
    if (discover) pieces.push(canvasCSS);
    if (backgroundLayer(appearance)) {
      // Keep wallpaper filters behind the page. Existing text and controls remain in
      // their natural painting order and never become descendants of the wallpaper.
      pieces.push(hasWallpaper
        ? 'body{isolation:isolate;background:transparent!important}'
        : 'body{isolation:isolate}');
      pieces.push(backgroundCSS(appearance, {
        ...options, selector: backdropSelector,
        ...(background.mode === 'slideshow' ? { slides: [] } : {}),
      }));
    }
  }
  for (const element of elements) {
    const selector = safeSelector(element.selector);
    if (selector) pieces.push(surfaceCSS(element.appearance, selector, { ...options, includeReadability: true }));
  }
  return { css: pieces.join('\n'), textureSelector: [...websiteTextures].join(',') };
}

async function loadURLs(keys, reader) {
  const urls = new Map();
  let length = 0;
  for (const key of keys) {
    const url = await reader(key).catch(() => null);
    if (url && length + url.length <= maxAssetLength) {
      urls.set(key, url);
      length += url.length;
    }
    if (length >= maxAssetLength) break;
  }
  return urls;
}

export async function renderWebsite(state, url, dark, preview) {
  const { active, appearance, websiteLayout } = selectionFor(state, url, dark, preview);
  if (!active.length) return null;
  const elements = active.flatMap(profile => profile.elements).slice(-maxElementOverrides);
  const discover = Boolean(appearance && adapterFor(url) === 'website');
  const generate = resources => generateStyles(elements, appearance, websiteLayout, url, discover, resources);
  const localKeys = new Set();
  const bundledKeys = new Set();
  generate({
    assetURL: key => { if (key) localKeys.add(key); return null; },
    bundledURL: key => { if (key) bundledKeys.add(key); return null; },
  });
  const [local, bundled] = await Promise.all([
    loadURLs(localKeys, readAssetURL), loadURLs(bundledKeys, readBundledURL),
  ]);
  let styles = generate({
    assetURL: key => local.get(key) ?? null,
    bundledURL: key => bundled.get(key) ?? null,
  });
  // Large sets of custom element textures can exceed browser message budgets.
  // Preserve the theme and effect settings with their CSS-only fallback.
  if (styles.css.length > maxGeneratedLength) {
    const budget = maxGeneratedLength / 2;
    const underBudget = value => value && value.length <= budget ? value : null;
    styles = generate({
      assetURL: () => null,
      bundledURL: key => underBudget(bundled.get(key)),
    });
  }
  if (styles.css.length > maxGeneratedLength) {
    styles = generate({ assetURL: () => null, bundledURL: () => null });
  }

  const customPieces = [];
  for (const profile of active) {
    if (!profile.css) continue;
    const validated = validateCSS(profile.css);
    if (validated.ok) customPieces.push(validated.css);
  }
  const background = appearance?.background;
  return {
    ...styles,
    customCss: customPieces.join('\n'),
    hasBackground: backgroundLayer(appearance),
    textBackground: (appearance !== null && usesTextBackground(appearance.typography))
      || elements.some(element => usesTextBackground(element.appearance.typography)),
    pageLayout: discover ? {
      revealCanvas: background.mode !== 'original',
      knownSurfaces: Object.values(surfacesFor(url)).join(','),
      selectedElements: elements.map(({ selector }) => safeSelector(selector)).filter(Boolean).join(','),
    } : null,
    slideshow: background?.mode === 'slideshow' && background.slides.length ? {
      ids: background.slides, interval: background.interval, shuffle: background.shuffle,
    } : null,
  };
}
