import { access, readdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appearanceCSS, backgroundCSS, cssImageURL, defaultAppearance, glassFinishes,
  normalizeAppearance, readableInk, surfaceCSS, surfaceGlass, wallpaperSlugs,
} from '../extension/core/appearance.js';
import { mountSlideshow } from '../extension/core/background.js';
import { bundledThemes, findBundledTheme, themeGroups } from '../extension/core/themes.js';

const image = 'img-' + 'a'.repeat(64);
const otherImage = 'img-' + 'b'.repeat(64);
const dataImage = 'data:image/webp;base64,YQ==';
const secondDataImage = 'data:image/webp;base64,Yg==';

test('keeps saved outlines and renders solid readability modes separately', () => {
  const oldTheme = { typography: { textOutline: 'dark' } };
  assert.equal(normalizeAppearance(oldTheme).typography.textReadability, 'outline-dark');
  assert.match(appearanceCSS(oldTheme), /-webkit-text-stroke:2px #fff/);
  const updated = { typography: { textOutline: 'dark', textReadability: 'background-light' } };
  const css = appearanceCSS(updated);
  assert.match(css, /::highlight\(appearance-studio-text\)\{background-color:#ffffff;color:#000000;/);
  assert.doesNotMatch(css, /-webkit-text-stroke:2px/);
  assert.equal(normalizeAppearance({ typography: { textOutline: 'dark', textReadability: 'off' } }).typography.textReadability, 'off');
  const outline = appearanceCSS({ typography: { textReadability: 'outline-light', textOutlineWidth: 3.5 } });
  assert.match(outline, /-webkit-text-stroke:3\.5px #000/);
});

test('all bundled themes normalize and reference the packaged wallpapers', async () => {
  assert.deepEqual(themeGroups.map(group => group.themes.length), [8, 12, 12, 12]);
  assert.deepEqual(themeGroups.map(group => group.name), ['Black & White', 'Color', 'Creative', 'Aero & Y2K']);
  assert.equal(new Set(bundledThemes.map(theme => theme.id)).size, 44);
  assert.equal(new Set(bundledThemes.map(theme => theme.name)).size, 44);
  const cssValues = [];
  for (const theme of bundledThemes) {
    assert.strictEqual(findBundledTheme(theme.id), theme);
    assert.deepEqual(normalizeAppearance(theme.appearance), theme.appearance);
    cssValues.push(appearanceCSS(theme.appearance, { surfaces: { sidebar: '.sidebar', panel: '.card' } }));
    if (theme.wallpaper) {
      await access(new URL(`../extension/assets/themes/${theme.wallpaper}.webp`, import.meta.url));
      assert.match(cssValues.at(-1), new RegExp(`${theme.wallpaper}\\.webp`));
    }
  }
  assert.equal(new Set(cssValues).size, 44);
  const files = await readdir(new URL('../extension/assets/themes/', import.meta.url));
  assert.deepEqual(files.sort(), wallpaperSlugs.map(name => name + '.webp').sort());
});

test('the fifteen enabled glass finishes have distinct material CSS', () => {
  const generated = Object.keys(glassFinishes).filter(key => key !== 'off').map(finish => surfaceCSS({
    glass: { finish, texture: image, intensity: 100, transparency: 0, blur: 4, backdrop: 8, surfaceOpacity: 60 },
  }, '.panel', { assetURL: () => dataImage }));
  assert.equal(generated.length, 15);
  assert.equal(new Set(generated).size, 15);
  for (const css of generated) {
    assert.match(css, /::before\{/);
    assert.match(css, /pointer-events:none/);
    assert.match(css, /filter:saturate\(1\) blur\(4px\)/);
    assert.match(css, /backdrop-filter:blur\(8px\)/);
  }
  assert.match(generated.at(-1), /data:image\/webp/);
  assert.doesNotMatch(surfaceCSS(defaultAppearance, '.panel'), /::before|animation|transition/);
});

test('texture references deduplicate while preserving texture detail and dual tints', () => {
  const appearance = { glass: { finish: 'water', tint: '#1a4664', tint2: '#e9fffa' } };
  const css = appearanceCSS(appearance, {
    surfaces: { panel: '.panel', card: '.card', sidebar: '.sidebar' },
    bundledURL: () => dataImage,
    includeBackground: false,
  });
  assert.equal(css.split(dataImage).length - 1, 1);
  assert.match(css, /linear-gradient\(139deg,#1a4664 4%,#e9fffa 83%\)/);
  assert.match(css, /mask:var\(--as-material-bundled-glass-water-webp\)/);
  assert.match(css, /background-blend-mode:luminosity, normal/);
  const synced = normalizeAppearance({ ...appearance, surfaces: { panel: { tint: '#ffffff' } } });
  assert.equal(surfaceGlass(synced, 'panel').tint, '#1a4664');
  assert.equal(surfaceGlass({ ...synced, syncSurfaces: false }, 'panel').tint, '#ffffff');
  assert.equal(surfaceGlass({ ...synced, syncSurfaces: false }, 'panel').tint2, '#e9fffa');
});

test('wallpaper filters stay on the independent layers and motion is opt-in', () => {
  const value = {
    background: { mode: 'image', image, opacity: 65, blur: 14, attachment: 'scroll', overlayOpacity: 40 },
    border: { style: 'glow', pulse: true, hover: true },
  };
  const background = backgroundCSS(value, { assetURL: () => dataImage });
  assert.match(background, /\[data-as-background\]\)\{display:block;position:absolute;.*pointer-events:none/);
  assert.match(background, /\[data-as-wallpaper="0"\][^{]*\{[^}]*opacity:calc\(var\(--as-wallpaper-opacity,1\) \* 0.65\);/);
  assert.match(background, /\[data-as-wallpaper="0"\][^{]*\{[^}]*filter:.*blur\(14px\)/);
  assert.match(background, /prefers-reduced-motion:reduce/);
  const css = appearanceCSS(value, { surfaces: { button: '.button' } });
  assert.match(css, /prefers-reduced-motion:no-preference/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.doesNotMatch(css, /:root\{[^}]*blur\(/);
  assert.match(backgroundCSS(defaultAppearance), /display:none/);
});

test('panel glass leaves the wallpaper clear unless its own overlay is enabled', () => {
  const appearance = {
    background: { mode: 'image', image },
    glass: { finish: 'glossy' },
  };
  const options = { assetURL: () => dataImage };
  assert.equal(normalizeAppearance(appearance).background.glassOverlay, false);
  assert.doesNotMatch(backgroundCSS(appearance, options), /::after/);
  assert.match(surfaceCSS(appearance, '.card'), /::before/);
  const optedIn = { ...appearance, background: { ...appearance.background, glassOverlay: true } };
  assert.match(backgroundCSS(optedIn, options), /::after/);
  assert.doesNotMatch(backgroundCSS({ ...optedIn, glass: { finish: 'off' } }, options), /::after/);
});

test('appearance values and URL resolvers fail closed on malformed input', () => {
  const malicious = normalizeAppearance({
    scheme: '--x:evil',
    colors: { text: 'red}body{background:url(https://invalid.example)' },
    background: {
      mode: 'image', image: 'https://invalid.example', wallpaper: '../../bad',
      slides: Array.from({ length: 25 }, () => image), blur: Infinity,
    },
    glass: { color: '#FF00AA', texture: 'data:image/svg+xml,evil', finish: '@import' },
    typography: { size: 250, font: 'free-form-font', letterSpacing: Number.NaN },
  });
  assert.deepEqual(normalizeAppearance(malicious), malicious);
  assert.equal(malicious.colors.text, defaultAppearance.colors.text);
  assert.equal(malicious.background.image, null);
  assert.equal(malicious.background.wallpaper, null);
  assert.equal(malicious.background.slides.length, 24);
  assert.equal(malicious.glass.color, '#ff00aa');
  assert.equal(malicious.glass.texture, null);
  assert.equal(malicious.glass.finish, 'off');
  assert.equal(malicious.typography.size, 28);
  assert.equal(malicious.typography.font, null);
  assert.equal(cssImageURL('data:image/svg+xml;base64,YQ=='), 'none');
  assert.equal(cssImageURL('https://invalid.example/wallpaper.webp', true), 'none');
  assert.equal(cssImageURL('data:image/webp;base64,YQ==");bad-css'), 'none');
  assert.equal(cssImageURL('file:///etc/passwd', true), 'none');
  assert.equal(cssImageURL(dataImage), `url("${dataImage}")`);
  assert.equal(readableInk('#222222', '#111111'), '#ffffff');
  assert.equal(readableInk('#112244', '#ffffff'), '#112244');
});

test('slideshow resolves only current images and cleans up layer styles', async () => {
  const properties = [new Map(), new Map()];
  const frame = index => ({
    style: {
      setProperty: (key, value) => properties[index].set(key, value),
      removeProperty: key => properties[index].delete(key),
    },
  });
  const page = new EventTarget();
  page.hidden = true;
  const layer = {
    ownerDocument: page,
    querySelector: selector => frame(selector.includes('"1"') ? 1 : 0),
  };
  const loaded = [];
  const player = mountSlideshow(layer, {
    background: { mode: 'slideshow', slides: [image, otherImage] },
  }, {
    assetURL: async id => {
      loaded.push(id);
      return id === image ? dataImage : secondDataImage;
    },
  });
  await Promise.resolve();
  assert.deepEqual(loaded, [image]);
  assert.equal(properties[0].get('--as-wallpaper-opacity'), '1');
  await player.next();
  assert.deepEqual(loaded, [image, otherImage]);
  assert.equal(properties[1].get('--as-wallpaper-url'), `url("${secondDataImage}")`);
  assert.equal(properties[1].get('--as-wallpaper-opacity'), '1');
  await player.previous();
  assert.equal(properties[0].get('--as-wallpaper-url'), `url("${dataImage}")`);
  player.destroy();
  assert.equal(properties[0].size + properties[1].size, 0);
});
