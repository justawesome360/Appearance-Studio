// SPDX-License-Identifier: GPL-3.0-only
import {
  defaultAppearance, normalizeAppearance, readableInk, surfaceGlass, usesTextBackground,
} from "./appearance-model.js";
import { bundledAssetURL, cssFontURL, cssImageURL } from "./assets-css.js";
import { backgroundCSS, backgroundMaterial } from "./background.js";
import { materialOverlay, materialPattern, rgba } from "./materials.js";
import "./text-highlight.js";

const { name: defaultHighlightName } = globalThis[Symbol.for("appearance-studio.text-highlight")];

export {
  colorLabels, defaultAppearance, fontFamilies, glassFinishes, normalizeAppearance,
  readableInk, surfaceGlass, surfaceLabels, textReadabilityOptions, usesTextBackground, wallpaperSlugs,
} from "./appearance-model.js";
export { bundledAssetURL, cssImageURL } from "./assets-css.js";
export { backgroundCSS } from "./background.js";

function styles(important) {
  return (selector, declarations) => {
    const body = declarations
      .map(([property, value]) => `${property}:${value}${important ? " !important" : ""};`)
      .join("");
    return `${selector}{${body}}`;
  };
}

const quotedFamilies = {
  system: "system-ui,sans-serif",
  geist: '"AS Geist",system-ui,sans-serif',
  serif: '"AS DejaVu Serif",Georgia,serif',
  mono: '"AS DejaVu Mono",monospace',
};

function importedFamily(font) {
  return `"AS Imported Font ${font}"`;
}

function fontStack({ family, font }) {
  if (family === "custom") return font ? `${importedFamily(font)},system-ui,sans-serif` : quotedFamilies.system;
  return quotedFamilies[family];
}

function fontRules(value, assetURL, bundledURL) {
  const { family, font } = value.typography;
  switch (family) {
    case "geist":
      return `@font-face{font-family:"AS Geist";src:${cssFontURL(bundledURL("geist.woff2"), true)};font-weight:100 900;font-display:swap;}`;
    case "serif":
    case "mono": {
      const name = family === "serif" ? "Serif" : "Mono";
      return [["regular", 400], ["bold", 700]]
        .map(([variant, weight]) =>
          `@font-face{font-family:"AS DejaVu ${name}";src:${cssFontURL(bundledURL(`dejavu-${family}-${variant}.woff`), true)};font-weight:${weight};font-display:swap;}`)
        .join("\n");
    }
    case "custom": {
      const url = font ? cssFontURL(assetURL(font)) : "none";
      return url === "none" ? "" : `@font-face{font-family:${importedFamily(font)};src:${url};font-display:swap;}`;
    }
    default:
      return "";
  }
}

function paletteVars(appearance) {
  const { colors, autoContrast } = appearance;
  const vars = Object.entries(colors).map(([name, value]) => [`--as-${name}`, value]);
  const ink = autoContrast ? readableInk(colors.text, colors.button) : colors.text;
  vars.push(["--as-button-ink", ink]);
  for (const name of ["background", "sidebar", "panel", "input", "selection"]) {
    vars.push([`--as-${name}-ink`, autoContrast ? readableInk(colors.text, colors[name]) : colors.text]);
  }
  return vars;
}

function readabilityCSS(typography, root, rule, highlightName) {
  const mode = typography.textReadability;
  if (mode === "off") return "";
  if (!usesTextBackground(typography)) {
    const light = mode === "outline-light";
    return rule(root, [
      ["-webkit-text-fill-color", light ? "#fff" : "#000"],
      ["-webkit-text-stroke", `2px ${light ? "#000" : "#fff"}`],
      ["paint-order", "stroke fill"],
    ]);
  }

  const light = mode === "background-light";
  const fill = light ? "#fff" : "#000";
  const ink = light ? "#000" : "#fff";
  const scope = `:is(${root}, ${root} *)`;
  const editors = ':is(input, textarea, select, [contenteditable]:not([contenteditable="false"]), [aria-hidden="true"], [role="img"])';
  const preview = "[data-as-text-preview]";
  const exclusions = [editors, `${editors} *`];
  if (highlightName === defaultHighlightName) exclusions.push(preview, `${preview} *`);
  const allowed = `:not(:where(${exclusions.join(",")}))`;
  const highlight = `::highlight(${highlightName})`;
  const native = rule(`${scope}${allowed}${highlight}`, [["background-color", fill], ["color", ink]]);

  // Older Firefox paints a thick underline behind each line without changing the text's box.
  const textBlocks = "h1,h2,h3,h4,h5,h6,p,li,dt,dd,td,th,pre,figcaption,summary,[role=heading]";
  const containers = "div,section,article,header,footer,main,nav,aside";
  const leafBlocks = `:is(${textBlocks},:is(${containers}):not(:has(:is(${textBlocks},${containers}))))`;
  const inlineText = `:is(a,span,strong,em,label,button):not(${leafBlocks} *)`;
  const legacy = rule(`${scope}:where(${leafBlocks},${inlineText})${allowed}`, [
    ["color", ink], ["-webkit-text-fill-color", "currentColor"], ["text-decoration-line", "underline"],
    ["text-decoration-color", fill], ["text-decoration-style", "solid"], ["text-decoration-thickness", "1.18em"],
    ["text-underline-offset", "-.93em"], ["text-decoration-skip-ink", "none"],
  ]);
  return `${native}\n@supports not selector(${highlight}){${legacy}}`;
}

function rootCSS(appearance, root, rule, { important, websiteLayout, includeBackground, highlightName }) {
  const { typography, border, scheme, colors, background } = appearance;
  const density = typography.density === "compact" ? .8 : typography.density === "spacious" ? 1.22 : 1;
  const defaults = defaultAppearance.typography;
  const fields = [
    ...paletteVars(appearance), ["color-scheme", scheme === "auto" ? "light dark" : scheme],
    ["color", "var(--as-text)"], ["accent-color", "var(--as-accent)"], ["--as-radius", `${border.radius}px`],
    ["--as-font", fontStack(typography)], ["--as-font-size", `${typography.size}px`],
    ["--as-font-weight", typography.weight], ["--as-letter-spacing", `${typography.letterSpacing}px`],
    ["--as-line-height", typography.lineHeight], ["--as-padding", `${typography.padding * density}px`],
    ["--as-margin", `${typography.margin * density}px`], ["--as-gap", `${typography.gap * density}px`],
  ];
  // On sites, preserve the root rem unit and the layout built on it unless the user enables layout changes.
  if (!important || typography.family !== defaults.family) fields.push(["font-family", "var(--as-font)"]);
  if (!important || websiteLayout) {
    fields.push(["font-size", "var(--as-font-size)"], ["font-weight", "var(--as-font-weight)"],
      ["line-height", "var(--as-line-height)"], ["letter-spacing", "var(--as-letter-spacing)"]);
  }

  const target = (selector) => `${root} ${selector}`;
  const content = [
    rule(root, fields),
    rule(target("a:any-link"), [["color", "var(--as-link)"]]),
    rule(`${root} ::selection`, [
      ["background-color", "var(--as-selection)"],
      ["color", "var(--as-selection-ink)"],
    ]),
  ];
  content.push(readabilityCSS(typography, root, rule, highlightName));
  if (includeBackground && (background.mode !== "original" || backgroundMaterial(appearance))) {
    const isDocument = root === ":root" || root === "html";
    const host = isDocument ? target("body") : root;
    const layer = [["isolation", "isolate"]];
    if (background.mode !== "original") {
      if (isDocument) content.push(rule(root, [["background-color", "var(--as-background)"]]));
      layer.push(["background-color", "transparent"], ["background-image", "none"]);
    }
    content.push(rule(host, layer));
  }

  if (scheme === "auto") {
    const dark = normalizeAppearance({ ...appearance, scheme: "dark", colors: {} });
    for (const [key, value] of Object.entries(colors)) {
      if (value !== defaultAppearance.colors[key]) dark.colors[key] = value;
    }
    content.push(`@media(prefers-color-scheme:dark){${rule(root, paletteVars(dark))}}`);
  }
  return content.join("\n");
}

function fillKey(name) {
  return ({
    main: "background", sidebar: "sidebar", nav: "sidebar", button: "button", input: "input",
  })[name] ?? "panel";
}

function shadowsFor(appearance, glass, outline) {
  const { border } = appearance;
  const shadows = [];
  if (border.style === "glow" && border.width > 0 && border.glowSpread > 0) {
    shadows.push(`0 0 ${border.glowSpread * .4}px ${rgba(outline, border.glowStrength / 100)}`);
    shadows.push(`0 0 ${border.glowSpread}px ${rgba(outline, border.glowStrength / 160)}`);
  }
  const color = rgba(border.shadowColor, border.shadowOpacity / 100);
  if (border.outerShadow) shadows.push(`0 ${border.outerShadow / 4}px ${border.outerShadow}px ${color}`);
  if (border.innerShadow) shadows.push(`inset 0 1px ${border.innerShadow}px ${color}`);
  if (border.highlight) shadows.push(`inset 0 1px ${rgba(glass.highlight ?? "#ffffff", .54)}`);
  return shadows;
}

function surfaceRules(appearance, selector, {
  name, important, decorative, websiteLayout, websiteTextures, assetURL, bundledURL, imageStyle, inheritPalette, preserveBox,
}) {
  const { colors, border, typography, scheme, autoContrast, background } = appearance;
  const glass = surfaceGlass(appearance, name);
  const underWallpaper = name === "main" && background.mode !== "original" && !glass.color;
  const pattern = underWallpaper ? null
    : materialPattern(glass, { dark: scheme === "dark", assetURL, bundledURL, imageStyle });
  const rule = styles(important);
  const scope = `:is(${selector})`;
  const fillName = fillKey(name);
  const base = glass.color ?? colors[fillName];
  const tone = inheritPalette && !glass.color ? `var(--as-${fillName},${base})` : base;
  const fill = underWallpaper ? "transparent"
    : glass.surfaceOpacity === 100 ? tone : `color-mix(in srgb,${tone} ${glass.surfaceOpacity}%,transparent)`;
  const outline = border.color ?? colors.border;
  const contrast = autoContrast ? readableInk(colors.text, base) : colors.text;
  const ink = inheritPalette && !glass.color ? `var(--as-${fillName}-ink,${contrast})` : contrast;
  const enableBorder = !underWallpaper && border.style !== "off" && border.width > 0;
  const striped = border.style === "gradient" && enableBorder;
  const drawOverlay = decorative && pattern && name !== "input";
  const siteTexture = websiteTextures && pattern && !["input", "main", "conversation"].includes(name)
    && (glass.blur > 0 || glass.saturation !== 100);
  const fields = [
    ["--as-radius", `${border.radius}px`], ["--as-surface", tone],
    ["--as-surface-fill", fill], ["--as-surface-ink", ink], ["color", ink], ["background-color", fill],
    ["border-radius", "var(--as-radius)"],
  ];
  if (!preserveBox) fields.push(
    ["border-width", `${enableBorder ? border.width : 0}px`],
    ["border-style", enableBorder ? "solid" : "none"],
    ["border-color", striped ? "transparent" : outline],
  );
  if (websiteTextures) fields.push(["--as-site-texture", siteTexture ? "1" : "0"]);
  // Disable effect layers when no backdrop is available and keep replaced controls sharp.
  const backdrop = name !== "input" && name !== "button" ? glass.backdrop : 0;
  if (backdrop && glass.surfaceOpacity < 100 && !underWallpaper) {
    const blur = `blur(${backdrop}px) saturate(${glass.saturation}%)`;
    fields.push(["backdrop-filter", blur], ["-webkit-backdrop-filter", blur]);
  }
  if (pattern && !drawOverlay) {
    fields.push(["background", pattern.backdrop], ["background-color", fill]);
  }
  if (striped && !preserveBox) {
    if (!important || !pattern || drawOverlay) {
      fields.push(["background", `linear-gradient(${fill},${fill}) padding-box,linear-gradient(135deg,${colors.accent},${colors.accent2}) border-box`]);
    } else {
      fields.push(["border-image", `linear-gradient(135deg,${colors.accent},${colors.accent2}) 1`]);
    }
  }
  const shadows = underWallpaper ? [] : shadowsFor(appearance, glass, outline);
  if (preserveBox && enableBorder) shadows.unshift(`inset 0 0 0 ${border.width}px ${outline}`);
  const pulse = border.style === "glow" && border.pulse && shadows.length;
  if (shadows.length && !pulse) fields.push(["box-shadow", shadows.join(",")]);
  if (glass.color && autoContrast) fields.push(["--as-text", ink]);

  const normal = defaultAppearance.typography;
  if (important && name !== "main" && name !== "conversation") {
    if (typography.family !== normal.family) fields.push(["font-family", fontStack(typography)]);
    if (typography.size !== normal.size) fields.push(["font-size", `${typography.size}px`]);
    if (typography.weight !== normal.weight) fields.push(["font-weight", typography.weight]);
    if (typography.lineHeight !== normal.lineHeight) fields.push(["line-height", typography.lineHeight]);
    if (typography.letterSpacing !== normal.letterSpacing) fields.push(["letter-spacing", `${typography.letterSpacing}px`]);
  }
  if (websiteLayout && ["panel", "card", "user", "assistant", "code"].includes(name)) {
    if (typography.padding !== normal.padding || typography.density !== normal.density) fields.push(["padding", "var(--as-padding)"]);
    if (typography.margin !== normal.margin) fields.push(["margin", "var(--as-margin)"]);
  }

  const rules = [rule(scope, fields)];
  if (drawOverlay || siteTexture) {
    const pseudo = materialOverlay(pattern, glass, true).map(field => {
      const separator = field.indexOf(":");
      return [field.slice(0, separator), field.slice(separator + 1)];
    });
    if (drawOverlay) {
      rules.push(rule(scope, [["isolation", "isolate"]]), rule(`${scope}::before`, pseudo));
    } else {
      websiteTextures.add(scope);
      const mark = "data-as-website-texture";
      const before = `${scope}:where([${mark}^="before"])::before`;
      const after = `${scope}:where([${mark}^="after"])::after`;
      const child = `${scope}:where([${mark}^="child"]) > as-website-texture`;
      rules.push(
        rule(`${scope}:where([${mark}])`, [["isolation", "isolate"], ["background-image", "none"]]),
        rule(`${scope}:where([${mark}$="-static"])`, [["position", "relative"], ["inset", "auto"]]),
        rule(`${before},${after},${child}`, [["display", "block"], ...pseudo]),
      );
    }
  }
  if (name === "button" && border.hover) {
    rules.push(rule(scope, [["transition", `border-color ${border.duration}ms ease,box-shadow ${border.duration}ms ease`]]));
    rules.push(rule(`${scope}:hover`, [["border-color", colors.accent2], ["box-shadow",
      `0 0 0 2px ${rgba(colors.accent2, .3)}${shadows.length ? "," + shadows.join(",") : ""}`]]));
    rules.push(`@media(prefers-reduced-motion:reduce){${rule(scope, [["transition", "none"]])}}`);
  }
  if (pulse) {
    const animation = `as-glow-${outline.slice(1)}-${Math.round(border.glowSpread)}-${Math.round(border.glowStrength)}`;
    rules.push(styles(false)(scope, [["box-shadow", shadows.join(",")]]));
    rules.push(`@keyframes ${animation}{50%{box-shadow:0 0 ${border.glowSpread * .37}px ${rgba(outline, border.glowStrength / 220)};}}`);
    rules.push(`@media(prefers-reduced-motion:no-preference){${rule(scope, [["animation", `${animation} 3.2s ease-in-out infinite`]])}}`);
  }
  return rules.join("\n");
}

export function surfaceCSS(value, selector, {
  name = "panel", assetURL = () => null, bundledURL = bundledAssetURL,
  important = false, decorative = !important, websiteLayout = false, websiteTextures, includeReadability = false,
} = {}) {
  const appearance = normalizeAppearance(value);
  return [
    fontRules(appearance, assetURL, bundledURL),
    surfaceRules(appearance, selector, { name, assetURL, bundledURL, important, decorative, websiteLayout, websiteTextures }),
    includeReadability ? readabilityCSS(appearance.typography, selector, styles(important), defaultHighlightName) : "",
  ].filter(Boolean).join("\n");
}

export function appearanceCSS(value, {
  root = ":root", surfaces = {}, detectedSurfaces = {}, assetURL = () => null, bundledURL = bundledAssetURL,
  important = false, slideIndex = 0, includeBackground = true, includeRoot = true, websiteLayout = false, websiteTextures,
  backgroundSelector = "[data-as-background]", backgroundPosition = "fixed", decorative = !important,
  highlightName = defaultHighlightName,
} = {}) {
  const appearance = normalizeAppearance(value);
  const rule = styles(important);
  const imageVars = new Map();
  const imageStyle = (id, bundled) => {
    const key = `--as-material-${bundled ? "bundled" : "local"}-${id.replaceAll(".", "-")}`;
    if (imageVars.has(key)) return `var(${key})`;
    const value = cssImageURL(bundled ? bundledURL(id) : assetURL(id), bundled);
    if (value === "none") return value;
    imageVars.set(key, value);
    return `var(${key})`;
  };
  const result = [fontRules(appearance, assetURL, bundledURL)];
  if (includeRoot) result.push(rootCSS(appearance, root, rule, { important, websiteLayout, includeBackground, highlightName }));
  if (includeBackground) result.push(backgroundCSS(appearance, {
    selector: backgroundSelector, assetURL, bundledURL, slides: [slideIndex, null], important, position: backgroundPosition,
  }));
  for (const [group, detected] of [[surfaces, false], [detectedSurfaces, true]]) {
    for (const [name, selector] of Object.entries(group)) {
      if (!selector) continue;
      result.push(surfaceRules(appearance, selector, {
        name, assetURL, bundledURL, imageStyle, important, decorative, websiteLayout, websiteTextures, inheritPalette: true,
        preserveBox: detected && !websiteLayout,
      }));
    }
  }
  if (imageVars.size) result.push(rule(root, Array.from(imageVars)));
  return result.filter(Boolean).join("\n");
}
