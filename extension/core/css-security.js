// SPDX-License-Identifier: GPL-3.0-only
/*
 * Resource-free author CSS. Tokenization preserves CSS token boundaries, then
 * a conservative grammar admits only reviewed rules, properties and functions.
 * This module runs identically in extension pages, workers and Node.
 */

const MAX_LENGTH = 100_000;
const MAX_TOKENS = 35_000;
const MAX_DEPTH = 24;
const words = (text) => new Set(text.trim().split(/\s+/));

const properties = words(`
  accent-color align-content align-items align-self animation animation-delay
  animation-direction animation-duration animation-fill-mode animation-iteration-count
  animation-name animation-play-state animation-timing-function appearance
  aspect-ratio backdrop-filter backface-visibility background background-attachment
  background-blend-mode background-clip background-color background-image
  background-origin background-position background-position-x background-position-y
  background-repeat background-size block-size border border-block border-block-color
  border-block-end border-block-end-color border-block-end-style border-block-end-width
  border-block-start border-block-start-color border-block-start-style border-block-start-width
  border-block-style border-block-width border-bottom border-bottom-color
  border-bottom-left-radius border-bottom-right-radius border-bottom-style
  border-bottom-width border-collapse border-color border-end-end-radius
  border-end-start-radius border-image border-image-outset border-image-repeat
  border-image-slice border-image-source border-image-width border-inline
  border-inline-color border-inline-end border-inline-end-color border-inline-end-style
  border-inline-end-width border-inline-start border-inline-start-color
  border-inline-start-style border-inline-start-width border-inline-style
  border-inline-width border-left border-left-color border-left-style border-left-width
  border-radius border-right border-right-color border-right-style border-right-width
  border-spacing border-start-end-radius border-start-start-radius border-style border-top
  border-top-color border-top-left-radius border-top-right-radius border-top-style
  border-top-width border-width bottom box-decoration-break box-shadow box-sizing
  break-after break-before break-inside caption-side caret-color clear clip clip-path
  color color-scheme column-count column-fill column-gap column-rule column-rule-color
  column-rule-style column-rule-width column-span column-width columns contain
  contain-intrinsic-block-size contain-intrinsic-height contain-intrinsic-inline-size
  contain-intrinsic-size contain-intrinsic-width container container-name container-type
  content content-visibility counter-increment counter-reset counter-set cursor direction
  display empty-cells fill fill-opacity fill-rule filter flex flex-basis flex-direction
  flex-flow flex-grow flex-shrink flex-wrap float flood-color flood-opacity
  font-family font-feature-settings font-kerning font-optical-sizing font-size
  font-size-adjust font-stretch font-style font-synthesis font-synthesis-small-caps
  font-synthesis-style font-synthesis-weight font-variant font-variant-caps
  font-variant-east-asian font-variant-ligatures font-variant-numeric
  font-variant-position font-variation-settings font-weight forced-color-adjust
  gap grid grid-area grid-auto-columns grid-auto-flow grid-auto-rows grid-column
  grid-column-end grid-column-gap grid-column-start grid-gap grid-row grid-row-end
  grid-row-gap grid-row-start grid-template grid-template-areas grid-template-columns
  grid-template-rows height hyphens image-rendering inline-size inset inset-block
  inset-block-end inset-block-start inset-inline inset-inline-end inset-inline-start
  isolation justify-content justify-items justify-self left letter-spacing lighting-color
  line-break line-height list-style-image list-style-position list-style-type margin
  margin-block margin-block-end margin-block-start margin-bottom margin-inline
  margin-inline-end margin-inline-start margin-left margin-right margin-top mask
  mask-clip mask-composite mask-image mask-mode mask-origin mask-position mask-repeat
  mask-size mask-type max-block-size max-height max-inline-size max-width min-block-size
  min-height min-inline-size min-width mix-blend-mode object-fit object-position
  offset offset-anchor offset-distance offset-path offset-position offset-rotate
  opacity order orphans outline outline-color outline-offset outline-style outline-width
  overflow overflow-anchor overflow-clip-margin overflow-wrap overflow-x overflow-y
  overscroll-behavior overscroll-behavior-block overscroll-behavior-inline
  overscroll-behavior-x overscroll-behavior-y padding padding-block padding-block-end
  padding-block-start padding-bottom padding-inline padding-inline-end padding-inline-start
  padding-left padding-right padding-top paint-order perspective perspective-origin
  place-content place-items place-self pointer-events position quotes resize right rotate
  row-gap ruby-align ruby-position scale scroll-behavior scroll-margin scroll-margin-block
  scroll-margin-block-end scroll-margin-block-start scroll-margin-bottom scroll-margin-inline
  scroll-margin-inline-end scroll-margin-inline-start scroll-margin-left scroll-margin-right
  scroll-margin-top scroll-padding scroll-padding-block scroll-padding-block-end
  scroll-padding-block-start scroll-padding-bottom scroll-padding-inline
  scroll-padding-inline-end scroll-padding-inline-start scroll-padding-left
  scroll-padding-right scroll-padding-top scroll-snap-align scroll-snap-stop scroll-snap-type
  scrollbar-color scrollbar-gutter scrollbar-width shape-image-threshold shape-margin
  shape-outside stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset
  stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width tab-size
  table-layout text-align text-align-last text-combine-upright text-decoration
  text-decoration-color text-decoration-line text-decoration-skip-ink text-decoration-style
  text-decoration-thickness text-emphasis text-emphasis-color text-emphasis-position
  text-emphasis-style text-indent text-justify text-orientation text-overflow
  text-rendering text-shadow text-transform text-underline-offset text-underline-position
  text-wrap text-wrap-mode text-wrap-style top touch-action transform transform-box
  transform-origin transform-style transition transition-behavior transition-delay
  transition-duration transition-property transition-timing-function translate
  unicode-bidi user-select vertical-align visibility white-space white-space-collapse
  widows width will-change word-break word-spacing word-wrap writing-mode z-index zoom
  -webkit-backdrop-filter -webkit-background-clip -webkit-mask -webkit-mask-image
  -webkit-mask-position -webkit-mask-repeat -webkit-mask-size -webkit-text-fill-color
  -webkit-text-stroke -webkit-text-stroke-color -webkit-text-stroke-width -webkit-user-select
`);

const valueFunctions = words(`
  abs acos asin atan atan2 blur brightness calc circle clamp color color-mix
  conic-gradient contrast contrast-color cos cubic-bezier drop-shadow ellipse exp fit-content
  grayscale hsl hsla hue-rotate hwb hypot inset invert lab lch light-dark linear
  linear-gradient log matrix matrix3d max min minmax mod oklab oklch opacity path
  perspective polygon pow radial-gradient rem repeat repeating-conic-gradient
  repeating-linear-gradient repeating-radial-gradient rgb rgba rotate rotate3d rotatex
  rotatey rotatez round saturate scale scale3d scalex scaley scalez sepia sign sin
  skew skewx skewy sqrt steps tan translate translate3d translatex translatey translatez
`);

const selectorFunctions = words(`
  dir has host host-context is lang not nth-child nth-col nth-last-child nth-last-col
  nth-last-of-type nth-of-type part slotted state where
`);

const importableResources = words(`
  backdrop-filter background background-image border-image border-image-source clip-path
  content cursor fill filter font-family list-style-image list-style-type mask mask-image
  offset offset-path shape-outside stroke -webkit-backdrop-filter -webkit-mask -webkit-mask-image
`);
const inheritedValues = words('inherit revert revert-layer revert-rule unset');
const resourceStrings = words(`
  content font-feature-settings font-variation-settings grid grid-template
  grid-template-areas quotes text-emphasis text-emphasis-style text-overflow
`);
const fontFamilies = words('serif sans-serif monospace cursive fantasy system-ui');
// These counter styles cannot be replaced by a website's @counter-style definition.
const listStyles = words('none disc circle square disclosure-open disclosure-closed decimal');
const animationKeywords = words(`
  none normal reverse alternate alternate-reverse forwards backwards both running
  paused infinite ease ease-in ease-out ease-in-out linear step-start step-end
`);
const motionProperties = words(`
  animation animation-delay animation-direction animation-duration animation-fill-mode
  animation-iteration-count animation-name animation-play-state animation-timing-function
  scroll-behavior transition transition-behavior transition-delay transition-duration
  transition-property transition-timing-function
`);
const acceptsNone = words('animation animation-name transition transition-property');
const acceptsInitial = words('animation animation-name scroll-behavior transition transition-duration');
const acceptsZeroTime = words('animation transition transition-duration');
const noPreferenceQuery = ['(', 'prefers-reduced-motion', ':', 'no-preference', ')'];
const cssWideKeywords = words('initial inherit unset revert revert-layer revert-rule');
const digit = (character) => character >= '0' && character <= '9';
const space = (character) => character === ' ' || character === '\t' ||
  character === '\n' || character === '\r' || character === '\f';
const nameStart = (character) => character !== undefined &&
  (/[a-z_]/i.test(character) || character.charCodeAt(0) >= 0x80);
const nameCharacter = (character) => nameStart(character) || digit(character) || character === '-';
const startsName = (source, offset) => nameStart(source[offset]) ||
  (source[offset] === '-' && (nameStart(source[offset + 1]) || source[offset + 1] === '-'));
const symbolIs = (token, value) => token?.kind === 'symbol' && token.value === value;

function invalid(message, offset) {
  const error = new SyntaxError(message);
  error.offset = offset;
  throw error;
}

export function tokenizeCSS(source) {
  if (typeof source !== 'string') invalid('Enter CSS text.', 0);
  if (source.length > MAX_LENGTH) invalid('CSS exceeds the 100,000 character limit.', MAX_LENGTH);
  const control = /[\x00-\x08\x0b\x0e-\x1f\x7f]/.exec(source);
  if (control) invalid('CSS contains a control character.', control.index);

  const tokens = [];
  let offset = 0;
  const takeName = () => { while (nameCharacter(source[offset])) offset++; };
  while (offset < source.length) {
    if (tokens.length >= MAX_TOKENS) invalid('CSS contains too many tokens.', offset);
    const start = offset;
    const first = source[offset];
    const next = source[offset + 1];
    let kind = 'symbol';

    if (space(first)) {
      kind = 'space';
      while (space(source[offset])) offset++;
    } else if (first === '/' && next === '*') {
      kind = 'comment';
      const end = source.indexOf('*/', offset + 2);
      if (end < 0) invalid('Close the CSS comment.', start);
      offset = end + 2;
    } else if (first === '"' || first === "'") {
      kind = 'string';
      offset++;
      while (offset < source.length && source[offset] !== first) {
        const character = source[offset];
        if (character === '\\') invalid('CSS escapes are unavailable in resource-free styles.', offset);
        if (character === '\n' || character === '\r' || character === '\f') break;
        offset++;
      }
      if (source[offset] !== first) invalid('Close the CSS string.', start);
      offset++;
    } else if (first === '\\') {
      invalid('CSS escapes are unavailable in resource-free styles.', offset);
    } else if (first === '@' && startsName(source, offset + 1)) {
      kind = 'at';
      offset++;
      takeName();
    } else if (first === '#' && nameCharacter(next)) {
      kind = 'hash';
      offset++;
      takeName();
    } else {
      const numericOffset = first === '+' || first === '-' ? offset + 1 : offset;
      if (digit(source[numericOffset]) ||
          (source[numericOffset] === '.' && digit(source[numericOffset + 1]))) {
        kind = 'number';
        offset = numericOffset;
        while (digit(source[offset])) offset++;
        if (source[offset] === '.' && digit(source[offset + 1])) {
          offset++;
          while (digit(source[offset])) offset++;
        }
        if (source[offset] === 'e' || source[offset] === 'E') {
          const exponent = source[offset + 1];
          const exponentOffset = exponent === '+' || exponent === '-' ? offset + 2 : offset + 1;
          if (digit(source[exponentOffset])) {
            offset = exponentOffset + 1;
            while (digit(source[offset])) offset++;
          }
        }
        if (startsName(source, offset)) {
          kind = 'dimension';
          takeName();
        } else if (source[offset] === '%') {
          kind = 'percentage';
          offset++;
        }
      } else if (startsName(source, offset)) {
        kind = 'ident';
        takeName();
        if (source[offset] === '(') {
          kind = 'function';
          offset++;
        }
      } else {
        offset++;
      }
    }

    tokens.push({ kind, value: source.slice(start, offset), start, end: offset });
  }
  return tokens;
}

const valueSymbols = words(', + - * / !');
const selectorSymbols = words('. * > + ~ | : = ^ $ , -');
const conditionSymbols = words('. * > + ~ | : = ^ $ , - /');
const valueAtoms = words('ident hash number dimension percentage string');
const opens = new Map([['(', ')'], ['[', ']']]);

function commaGroups(tokens) {
  const groups = [[]];
  let depth = 0;
  for (const token of tokens) {
    if (!depth && symbolIs(token, ',')) {
      groups.push([]);
      continue;
    }
    if (!depth) groups.at(-1).push(token);
    if (token.kind === 'function' || opens.has(token.value)) depth++;
    else if (symbolIs(token, ')') || symbolIs(token, ']')) depth--;
  }
  return groups;
}

function animationNamespace(source) {
  let hash = 2166136261;
  for (let index = 0; index < source.length; index++) {
    hash = Math.imul(hash ^ source.charCodeAt(index), 16777619);
  }
  return `appearance-studio-${(hash >>> 0).toString(36)}-`;
}

function motionDisabled(property, values) {
  if (values.length !== 1) return false;
  const { kind, value } = values[0];
  const keyword = value.toLowerCase();
  if (keyword === 'none') return acceptsNone.has(property);
  if (keyword === 'initial') return acceptsInitial.has(property);
  if (keyword === 'auto') return property === 'scroll-behavior';
  return acceptsZeroTime.has(property) && kind === 'dimension' &&
    /^[-+]?(?:0+(?:\.0+)?|\.0+)(?:ms|s)$/.test(keyword);
}

class ResourceFreeSheet {
  constructor(tokens, length) {
    this.tokens = tokens.filter((token) => token.kind !== 'space' && token.kind !== 'comment');
    this.index = 0;
    this.length = length;
    this.keyframeNames = new Map();
    this.animationReferences = [];
  }

  get next() {
    return this.tokens[this.index];
  }

  fail(message, token = this.next) {
    invalid(message, token?.start ?? this.length);
  }

  takeSymbol(symbol) {
    if (!symbolIs(this.next, symbol)) return false;
    this.index++;
    return true;
  }

  requireSymbol(symbol) {
    if (!this.takeSymbol(symbol)) this.fail(`Expected “${symbol}”.`);
  }

  components(context, stops, depth) {
    if (depth > MAX_DEPTH) this.fail('CSS is nested too deeply.');
    const start = this.index;
    for (let token = this.next; token; token = this.next) {
      if (token.kind === 'symbol' && stops.includes(token.value)) break;
      this.index++;
      if (token.kind === 'function') {
        const name = token.value.slice(0, -1).toLowerCase();
        const allowed = context === 'selector' ? selectorFunctions.has(name) :
          valueFunctions.has(name) || (context === 'condition' &&
          (name === 'selector' || selectorFunctions.has(name)));
        if (!allowed) this.fail(`The ${name}() function is unavailable in resource-free CSS.`, token);
        this.components(context, ')', depth + 1);
        this.requireSymbol(')');
      } else if (token.kind === 'symbol' && opens.has(token.value)) {
        const close = opens.get(token.value);
        const grouping = context === 'selector' ? token.value === '[' :
          context === 'condition' || (depth > 0 && token.value === '(');
        if (!grouping) this.fail(`Unexpected “${token.value}” in ${context}.`, token);
        this.components(context, close, depth + 1);
        this.requireSymbol(close);
      } else {
        const symbols = { value: valueSymbols, selector: selectorSymbols, condition: conditionSymbols }[context];
        if (!valueAtoms.has(token.kind) && !(token.kind === 'symbol' && symbols.has(token.value))) {
          this.fail(`Unexpected token in ${context}.`, token);
        }
      }
    }
    return this.tokens.slice(start, this.index);
  }

  animation(property, values) {
    const groups = commaGroups(values);
    for (const group of groups) {
      if (!group.length) this.fail('Complete the animation declaration.', values[0]);
      const references = group.filter((token) => token.kind === 'ident' &&
        !cssWideKeywords.has(token.value.toLowerCase()) &&
        !(property === 'animation' ? animationKeywords.has(token.value.toLowerCase()) :
          token.value.toLowerCase() === 'none'));
      if (group.some((token) => inheritedValues.has(token.value.toLowerCase()))) {
        this.fail('Animation declarations must use local keyframes.', group[0]);
      }
      if (references.length > 1 || (property === 'animation-name' &&
          (group.length !== 1 || group[0].kind !== 'ident'))) {
        this.fail('Specify one local keyframe name per animation.', group[0]);
      }
      this.animationReferences.push(...references);
    }
  }

  declaration(motionAllowed) {
    const name = this.next;
    if (name?.kind !== 'ident') this.fail('Expected a CSS property name.');
    this.index++;
    const property = name.value.toLowerCase();
    if (!properties.has(property)) this.fail(`The ${name.value} property is outside the resource-free CSS allowlist.`, name);
    this.requireSymbol(':');

    const values = this.components('value', ';}', 0);
    const important = values.findIndex((token) => symbolIs(token, '!'));
    if (important >= 0) {
      const keyword = values[important + 1];
      if (important !== values.length - 2 || keyword?.kind !== 'ident' || keyword.value.toLowerCase() !== 'important') {
        this.fail('End the declaration with !important or remove the exclamation point.', values[important]);
      }
      values.length = important;
    }
    if (!values.length) this.fail(`The ${property} property needs a value.`);
    if (!motionAllowed && motionProperties.has(property) && !motionDisabled(property, values)) {
      this.fail('Put motion declarations inside @media (prefers-reduced-motion: no-preference).', name);
    }
    for (const value of values) {
      if ((value.kind === 'ident' && value.value.startsWith('--')) ||
          (value.kind === 'string' && !resourceStrings.has(property))) {
        this.fail(`The ${property} property uses an unsupported CSS value.`, value);
      }
      if (importableResources.has(property) && value.kind === 'ident' &&
          inheritedValues.has(value.value.toLowerCase())) {
        this.fail(`Set ${property} directly to avoid inheriting website resources.`, value);
      }
      if ((property === 'fill' || property === 'stroke') && value.kind === 'ident' &&
          (value.value.toLowerCase() === 'context-fill' || value.value.toLowerCase() === 'context-stroke')) {
        this.fail(`Set ${property} directly to avoid referencing website paint servers.`, value);
      }
    }

    if (property === 'font-family') {
      const groups = commaGroups(values);
      if (groups.some((group) => group.length !== 1 || group[0].kind !== 'ident' ||
          !fontFamilies.has(group[0].value.toLowerCase()))) {
        this.fail('Choose generic families such as system-ui, serif or monospace.', values[0]);
      }
    }
    if (property === 'list-style-type' &&
        (values.length !== 1 || !listStyles.has(values[0].value.toLowerCase()) &&
        values[0].value.toLowerCase() !== 'initial')) {
      this.fail('Choose a fixed list marker such as disc, square or decimal.', values[0]);
    }
    if (property === 'animation' || property === 'animation-name') this.animation(property, values);
  }

  declarations(motionAllowed) {
    while (!this.takeSymbol('}')) {
      if (this.takeSymbol(';')) continue;
      this.declaration(motionAllowed);
      if (!symbolIs(this.next, '}')) this.requireSymbol(';');
    }
  }

  keyframes(depth, motionAllowed) {
    const name = this.next;
    if (name?.kind !== 'ident' || cssWideKeywords.has(name.value.toLowerCase()) ||
        name.value.toLowerCase() === 'none') this.fail('Name the local keyframes.');
    this.index++;
    if (!this.keyframeNames.has(name.value)) this.keyframeNames.set(name.value, []);
    this.keyframeNames.get(name.value).push(name);
    this.requireSymbol('{');
    while (!this.takeSymbol('}')) {
      const steps = this.components('selector', '{', depth);
      for (const group of commaGroups(steps)) {
        const step = group[0];
        if (group.length !== 1 || (step.kind !== 'percentage' &&
            !(step.kind === 'ident' && /^(from|to)$/i.test(step.value)))) {
          this.fail('Use from, to or a percentage as the keyframe selector.', step);
        }
      }
      this.requireSymbol('{');
      this.declarations(motionAllowed);
    }
  }

  layerNames(prelude, statement) {
    if (!prelude.length && !statement) return;

    const groups = commaGroups(prelude);
    if (!statement && groups.length !== 1) this.fail('Name one layer per block.', prelude[0]);
    for (const group of groups) {
      if (!group.length || group.length % 2 === 0 ||
          group.some((token, index) => index % 2 ? !symbolIs(token, '.') : token.kind !== 'ident')) {
        this.fail('Use dotted layer names separated by commas.', group[0]);
      }
    }
  }

  atRule(depth, motionAllowed) {
    const at = this.next;
    const name = at.value.slice(1).toLowerCase();
    this.index++;
    if (name === 'keyframes' || name === '-webkit-keyframes') {
      this.keyframes(depth, motionAllowed);
      return;
    }
    if (name === 'layer') {
      const prelude = this.components('selector', ';{', depth);
      const statement = this.takeSymbol(';');
      this.layerNames(prelude, statement);
      if (statement) return;
    } else if (name === 'starting-style') {
      // This rule has no prelude and its body uses the same rule grammar.
    } else if (name === 'media' || name === 'supports' || name === 'container') {
      const condition = this.components('condition', '{', depth);
      if (!condition.length) this.fail(`The @${name} block needs a condition.`, at);
      if (name === 'media' && condition.length === noPreferenceQuery.length &&
          condition.every((token, index) => token.value.toLowerCase() === noPreferenceQuery[index])) {
        motionAllowed = true;
      }
    } else {
      this.fail(`The @${name} rule is unavailable in resource-free CSS.`, at);
    }
    this.requireSymbol('{');
    this.rules(depth + 1, true, motionAllowed);
  }

  rules(depth = 0, block = false, motionAllowed = false) {
    if (depth > MAX_DEPTH) this.fail('CSS is nested too deeply.');
    while (this.next) {
      if (block && this.takeSymbol('}')) return;
      if (this.next.kind === 'at') {
        this.atRule(depth, motionAllowed);
      } else {
        const selector = this.components('selector', '{', depth);
        if (commaGroups(selector).some((group) => !group.length)) this.fail('Enter a selector before the rule.');
        this.requireSymbol('{');
        this.declarations(motionAllowed);
      }
    }
    if (block) this.fail('Close the CSS rule with “}”.');
  }

  css(source) {
    this.rules();
    for (const reference of this.animationReferences) {
      if (!this.keyframeNames.has(reference.value)) {
        this.fail(`Define the “${reference.value}” keyframes in this stylesheet.`, reference);
      }
    }
    if (this.keyframeNames.size === 0) return source;
    const namespace = animationNamespace(source);
    const names = [...this.keyframeNames.values()].flat().concat(this.animationReferences);
    names.sort((first, second) => first.start - second.start);
    let start = 0;
    const chunks = [];
    for (const name of names) {
      chunks.push(source.slice(start, name.start), namespace);
      start = name.start;
    }
    chunks.push(source.slice(start));
    return chunks.join('');
  }
}

export function validateCSS(source) {
  try {
    const tokens = tokenizeCSS(source);
    const css = new ResourceFreeSheet(tokens, source.length).css(source);
    return { ok: true, css, error: null };
  } catch (error) {
    // If the parser cannot establish safety, none of the sheet is exposed for injection.
    if (typeof error.offset !== 'number') {
      return { ok: false, css: '', error: 'The stylesheet could not be safely validated.' };
    }
    const prefix = typeof source === 'string' ? source.slice(0, error.offset) : '';
    const lines = prefix.split(/\r\n|[\n\r\f]/);
    return { ok: false, css: '', error: `${error.message} (line ${lines.length}, column ${lines.at(-1).length + 1})` };
  }
}
