import assert from 'node:assert/strict';
import test from 'node:test';
import { tokenizeCSS, validateCSS } from '../extension/core/css-security.js';

function accept(css) {
  const result = validateCSS(css);
  assert.equal(result.ok, true, result.error ?? css);
  return result.css;
}

function reject(css, pattern) {
  const result = validateCSS(css);
  assert.equal(result.ok, false, String(css));
  assert.equal(result.css, '');
  assert.match(result.error, pattern ?? /line \d+, column \d+/);
}

test('tokenizer preserves CSS offsets, comments, dimensions and function names', () => {
  const css = '/* Note */\r\n.a:where(.x) { padding: -.25rem; width: 1.2e+2px; }';
  const tokens = tokenizeCSS(css);
  assert.equal(tokens.map(({ value }) => value).join(''), css);
  assert.equal(tokens.every(({ start, end, value }) => css.slice(start, end) === value), true);
  assert.deepEqual(tokens.filter(({ kind }) => kind === 'dimension').map(({ value }) => value),
    ['-.25rem', '1.2e+2px']);
  assert.equal(tokens.find(({ kind }) => kind === 'function').value, 'where(');
});

test('accepts common style features and complex selectors', () => {
  const css = `
    /* Literal URL-like text in comments and quoted content is permitted. */
    main > :is(.tile, [data-name="tile"]):not([hidden])::before {
      content: "https://example.invalid";
      color: color-mix(in oklab, #444 85%, #fff);
      background: linear-gradient(45deg, #abc, rgb(20 30 40 / 70%));
      margin: calc(1em + (2px * 2));
      font-family: system-ui, serif;
      list-style-type: decimal;
      color: inherit !important;
    }
  `;
  assert.equal(accept(css), css);
});

test('accepts stylesheet layers, responsive blocks and selector feature queries', () => {
  const css = `
    @layer structure, color;
    @layer structure {
      @supports selector(:has(main)) {
        @container article (min-width: 350px) {
          article > .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
      }
    }
    @media (prefers-color-scheme: dark) {
      :root { color-scheme: dark; }
    }
  `;
  assert.equal(accept(css), css);
});

test('isolates local keyframes and resolves references before or after declaration', () => {
  const css = `
    @media (prefers-reduced-motion: no-preference) {
      .tile { animation: lift 2s ease-in, settle 250ms linear; }
      @keyframes lift { from { opacity: .8; } 60%, to { opacity: 1; } }
      @keyframes settle { to { translate: 0 1px; } }
      .dialog { animation-name: settle; }
    }
  `;
  const result = accept(css);
  const namespace = result.match(/@keyframes (appearance-studio-[a-z0-9]+-)lift/)[1];
  assert.ok(result.includes(`animation: ${namespace}lift 2s ease-in, ${namespace}settle`));
  assert.ok(result.includes(`animation-name: ${namespace}settle`));
  assert.ok(result.includes(`@keyframes ${namespace}settle`));
  assert.equal(accept(css), result);
  reject('@media (prefers-reduced-motion: no-preference) { .tile { animation: webpage-motion 1s; } }', /Define the/);
  reject('@media (prefers-reduced-motion: no-preference) { .tile { animation-name: inherit; } }', /local keyframes/);
});

test('requires authored motion to respect the reduced-motion preference', () => {
  accept('.tile { animation: none; transition: 0s; transition-duration: 0ms; scroll-behavior: auto; }');
  accept('@media (prefers-reduced-motion: reduce) { .tile { animation-name: none !important; transition-property: none; } }');
  accept('@media (PREFERS-REDUCED-MOTION: no-preference) { @supports (color: red) { .tile { transition: opacity .5s; scroll-behavior: smooth; } } }');
  for (const css of [
    '.tile { animation-duration: 1s; }',
    '.tile { animation: local-frame 2s; }',
    '.tile { transition: color .5s; }',
    '.tile { scroll-behavior: smooth; }',
    '@media (prefers-reduced-motion: reduce) { .tile { transition: opacity .3s; } }',
    '@media (prefers-reduced-motion: no-preference), all { .tile { transition: opacity .3s; } }'
  ]) reject(css, /prefers-reduced-motion/);
});

test('blocks direct resource syntax and at-rules', () => {
  for (const css of [
    '@import "https://example.invalid/theme.css";',
    '@font-face { font-family: Theme; src: local("A"); }',
    'body { background-image: URL("https://example.invalid/image.png"); }',
    'body { cursor: url("data:image/png;base64,AA=="), auto; }',
    'body { filter: url(#local-filter); }',
    'body { background-image: image-set("example.png" 1x); }',
    'body { background-image: -webkit-image-set("example.png" 1x); }',
    'body { background-image: image("example.png"); }',
    'body { background-image: paint(site-worklet); }',
    'body { -moz-binding: none; }',
    '@namespace svg "https://example.invalid/a";',
    '@document url-prefix("https://example.invalid/") { body { color: red; } }',
    '@media all { @unknown { body { color: red; } } }'
  ]) reject(css);
});

test('blocks substitutions, author-defined resource aliases and escapes', () => {
  for (const css of [
    'body { --texture: none; }',
    'body { color: var(--website-color, red); }',
    'body { background-image: attr(data-image type(<url>)); }',
    'body { color: env(custom-color); }',
    'body { background: inherit; }',
    'body { cursor: revert-layer; }',
    'body { font-family: WebsiteFont, system-ui; }',
    'body { font-family: initial; }',
    'body { list-style-type: lower-roman; }',
    'body { list-style-type: website-counter; }',
    'body { stroke: context-fill; }',
    'body { color: color(--website-profile 1 0 0); }',
    String.raw`body { background-image: u\72l("example.png"); }`,
    String.raw`@\69mport "example.css";`,
    String.raw`body { color: r\67b(1 2 3); }`
  ]) reject(css);
});

test('fails closed on malformed CSS, non-text inputs and resource limits', () => {
  for (const css of [
    undefined,
    {},
    'body { color }',
    'body { color: }',
    'body { color: blue; color: green !any; }',
    'body { color: rgb(1 2 3; }',
    'body { content: "unfinished; }',
    'body { color: red; /* unfinished',
    'main, { color: red; }',
    'main[data-broken { color: red; }',
    'body { color: red; } }',
    '@media all { .tile { color: red; }',
    'body {\u0000 color: red; }',
    ' '.repeat(100_001),
    '.'.repeat(35_001),
    '@media all {'.repeat(26) + '}'.repeat(26)
  ]) reject(css);

  assert.equal(accept(''), '');
  assert.equal(accept('   /* comment */  '), '   /* comment */  ');
  reject('a { color: red; }\r\nb {\n  font-family: never-fetch;\n}', /line 3, column 16/);
});
