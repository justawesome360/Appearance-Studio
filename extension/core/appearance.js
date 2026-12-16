// SPDX-License-Identifier: GPL-3.0-only
import {
  dashboardSurfaceParents, defaultAppearance, defaultHighlightColor, normalizeAppearance, readableInk,
  surfaceBorder, surfaceGlass, usesTextBackground, usesTextBoxes,
} from "./appearance-model.js";
import { bundledAssetURL, cssFontURL, cssImageURL } from "./assets-css.js";
import { backgroundCSS, backgroundMaterial } from "./background.js";
import { materialOverlay, materialPattern, rgba } from "./materials.js";
import "./text-highlight.js";

const { name: defaultHighlightName, excludedText } = globalThis[Symbol.for("appearance-studio.text-highlight")];

export {
  colorLabels, dashboardSurfaceLabels, defaultAppearance, fontFamilies, glassFinishes, normalizeAppearance,
  readableInk, surfaceBorder, surfaceGlass, surfaceLabels, textReadabilityOptions, usesTextBackground, usesTextBoxes, wallpaperSlugs,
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

function readabilityCSS(typography, root, rule, highlightName, elementOverride = false) {
  const mode = typography.textReadability;
  const { textShadow: shadow, textHighlight: effect } = typography;
  if (mode === "off" && !shadow.enabled) return "";
  const scope = `:is(${root}, ${root} *)`;
  const exclusions = highlightName === defaultHighlightName ? `${excludedText},[data-as-text-preview]` : excludedText;
  const excluded = `:is(${exclusions})`;
  const text = `${scope}:not(:where(${excluded},${excluded} *))`;
  const highlight = `::highlight(${highlightName})`;
  const inkHighlight = `::highlight(${highlightName}-ink)`;
  const shadowValue = `${shadow.x}px ${shadow.y}px ${shadow.blur}px ${rgba(shadow.color, shadow.opacity / 100)}`;
  const backingShadow = shadow.enabled && shadow.target === "highlighter" && usesTextBackground(typography);
  const shadows = shadow.enabled && !backingShadow ? [["text-shadow", shadowValue]] : [];
  const rules = shadows.length ? [rule(text, shadows)] : [];
  if (mode === "off") return rules.join("\n");
  if (!usesTextBackground(typography)) {
    const light = mode === "outline-light";
    rules.push(rule(elementOverride ? text : root, [
      ["--as-text-effect", "outline"],
      ["-webkit-text-fill-color", light ? "#fff" : "#000"],
      ["-webkit-text-stroke", `${typography.textOutlineWidth}px ${light ? "#000" : "#fff"}`],
      ["paint-order", "stroke fill"],
    ]));
    if (elementOverride) rules.push(
      rule(root, [["--as-text-box-effect", "none"]]),
      rule(`${text}${highlight},${text}${inkHighlight}`, [["background-color", "transparent"], ["color", "currentColor"]]),
    );
    return rules.join("\n");
  }

  const base = effect.color ?? defaultHighlightColor(typography);
  const fill = effect.opacity === 100 ? base : rgba(base, effect.opacity / 100);
  const ink = readableInk(typography.textReadability === "background-light" ? "#000000" : "#ffffff", base);
  const boxes = usesTextBoxes(typography);
  const boxHost = `[data-as-text-host="${highlightName}"]`;
  rules.push(rule(root, [["--as-text-effect", "background"], ["--as-text-box-effect", boxes ? highlightName : "none"]]));
  if (elementOverride) rules.push(rule(text, [["-webkit-text-fill-color", "currentColor"], ["-webkit-text-stroke-width", "0"]]));
  rules.push(
    rule(`${text}${highlight}`, [["background-color", fill], ["color", ink], ...shadows]),
    rule(`${text}${inkHighlight}`, [["color", ink], ...shadows]),
  );
  if (boxes) {
    const layer = `${text}${boxHost} > as-text-backing`;
    const filter = `blur(${effect.blur}px) saturate(${100 + effect.glass / 2}%)`;
    const gloss = effect.glass / 100;
    const sheen = `linear-gradient(180deg,${rgba("#ffffff", gloss * .48)},transparent 52%,${rgba("#182643", gloss * .19)})`;
    rules.push(
      rule(`${text}${boxHost}`, [["isolation", "isolate"]]),
      rule(`${text}${boxHost}[data-as-text-relative]`, [["position", "relative"]]),
      rule(layer, [
        ["display", "block"], ["position", "absolute"], ["inset", "0 auto auto 0"], ["width", "0"], ["height", "0"],
        ["overflow", "visible"], ["pointer-events", "none"], ["user-select", "none"], ["z-index", "-1"],
      ]),
      rule(`${layer} > as-text-line`, [
        ["display", "block"], ["position", "absolute"], ["pointer-events", "none"], ["border-radius", `${effect.radius}px`],
        ["background-color", fill], ["background-image", gloss ? sheen : "none"],
        ["backdrop-filter", effect.blur || gloss ? filter : "none"],
        ["box-shadow", backingShadow ? shadowValue : "none"],
      ]),
    );
  }

  // Older Firefox paints a thick underline behind each line without changing the text's box.
  const textBlocks = "h1,h2,h3,h4,h5,h6,p,li,dt,dd,td,th,pre,figcaption,summary,[role=heading]";
  const containers = "div,section,article,header,footer,main,nav,aside";
  const leafBlocks = `:is(${textBlocks},:is(${containers}):not(:has(:is(${textBlocks},${containers}))))`;
  const inlineText = `:is(a,span,strong,em,label,button):not(${leafBlocks} *)`;
  const legacyText = `${text}:where(${leafBlocks},${inlineText})`;
  const legacyInk = rule(legacyText, [["color", ink], ["-webkit-text-fill-color", "currentColor"]]);
  const legacyFill = rule(`${legacyText}:not(:where(${boxHost},${boxHost} *))`, [
    ["text-decoration-line", "underline"], ["text-decoration-color", fill], ["text-decoration-style", "solid"],
    ["text-decoration-thickness", "1.18em"], ["text-underline-offset", "-.93em"], ["text-decoration-skip-ink", "none"],
  ]);
  rules.push(`@supports not selector(${highlight}){${legacyInk}${legacyFill}}`);
  return rules.join("\n");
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
  })[dashboardSurfaceParents[name] ?? name] ?? "panel";
}

function shadowsFor(border, glass, outline) {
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
  name, important, decorative, websiteLayout, websiteTextures, assetURL, bundledURL, imageStyle, inheritPalette, preserveBox, dashboard,
}) {
  const { colors, typography, scheme, autoContrast, background } = appearance;
  const glass = surfaceGlass(appearance, name);
  const border = surfaceBorder(appearance, name);
  const readingPanel = dashboard && (Object.hasOwn(dashboardSurfaceParents, name)
    || ["sidebar", "nav", "card", "panel", "dialog", "toast"].includes(name));
  const opaque = readingPanel && background.opaqueDashboardPanels;
  const layoutPanel = dashboard && (name === "featured" || name === "sites");
  const opacity = opaque ? 100 : glass.surfaceOpacity;
  const underWallpaper = name === "main" && background.mode !== "original" && !glass.color;
  const pattern = underWallpaper ? null
    : materialPattern(glass, { dark: scheme === "dark", assetURL, bundledURL, imageStyle });
  const rule = styles(important);
  const scope = `:is(${selector})`;
  const fillName = fillKey(name);
  const base = glass.color ?? colors[fillName];
  const paletteTone = inheritPalette && !glass.color ? `var(--as-${fillName},${base})` : base;
  const tone = layoutPanel ? `var(--layout-color,${paletteTone})` : paletteTone;
  const opacityValue = layoutPanel && !opaque ? `calc(${opacity}% * var(--layout-opacity,1))` : `${opacity}%`;
  const fill = underWallpaper ? "transparent"
    : opacity === 100 && (!layoutPanel || opaque) ? tone : `color-mix(in srgb,${tone} ${opacityValue},transparent)`;
  const outline = border.color ?? colors.border;
  const contrast = autoContrast ? readableInk(colors.text, base) : colors.text;
  const ink = inheritPalette && !glass.color ? `var(--as-${fillName}-ink,${contrast})` : contrast;
  const enableBorder = !underWallpaper && border.style !== "off" && border.width > 0;
  const striped = border.style === "gradient" && enableBorder;
  const transparentFill = opacity < 100 || (layoutPanel && !opaque);
  const gradientRing = striped && transparentFill && decorative && !preserveBox;
  const drawOverlay = decorative && pattern && name !== "input";
  const siteTexture = websiteTextures && pattern && !["input", "main", "conversation"].includes(name)
    && (glass.blur > 0 || glass.saturation !== 100);
  const fields = [
    ["--as-radius", `${border.radius}px`], ["--as-surface", tone],
    ["--as-surface-fill", fill], ["--as-surface-ink", ink], ["color", ink], ["background-color", fill],
    ["border-radius", "var(--as-radius)"],
  ];
  if (readingPanel) {
    fields.push(["--ink", ink], ["--muted", `color-mix(in srgb,${ink} 85%,${tone})`]);
    if (name === "sidebar") fields.push(["--sidebar-ink", ink], ["--sidebar-muted", "var(--muted)"]);
  }
  if (!preserveBox) fields.push(
    ["border-width", `${enableBorder ? border.width : 0}px`],
    ["border-style", enableBorder ? "solid" : "none"],
    ["border-color", striped ? "transparent" : outline],
  );
  if (websiteTextures) fields.push(["--as-site-texture", siteTexture ? "1" : "0"]);
  // Disable effect layers when no backdrop is available and keep replaced controls sharp.
  const backdrop = name !== "input" && name !== "button" ? glass.backdrop : 0;
  if (backdrop && !opaque && (opacity < 100 || layoutPanel) && !underWallpaper) {
    const blur = `blur(${backdrop}px) saturate(${glass.saturation}%)`;
    fields.push(["backdrop-filter", blur], ["-webkit-backdrop-filter", blur]);
  }
  if (pattern && !drawOverlay) {
    fields.push(["background", pattern.backdrop], ["background-color", fill]);
  }
  if (preserveBox && !pattern && ["nav", "sidebar"].includes(name)) fields.push(["background-image", "none"]);
  if (striped && !preserveBox && !gradientRing) {
    if (!transparentFill && (!important || !pattern || drawOverlay)) {
      fields.push(["background", `linear-gradient(${fill},${fill}) padding-box,linear-gradient(135deg,${colors.accent},${colors.accent2}) border-box`]);
    } else {
      fields.push(["border-image", `linear-gradient(135deg,${colors.accent},${colors.accent2}) 1`]);
    }
  }
  const shadows = underWallpaper ? [] : shadowsFor(border, glass, outline);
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
  if (name === "banner" && !drawOverlay) rules.push(rule(`${scope}::before`, [["content", "none"]]));
  if (gradientRing) rules.push(rule(`${scope}::after`, [
    ["content", '""'], ["position", "absolute"], ["inset", `${-border.width}px`], ["border-radius", "inherit"],
    ["padding", `${border.width}px`], ["pointer-events", "none"], ["background", `linear-gradient(135deg,${colors.accent},${colors.accent2})`],
    ["mask", "linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0)"], ["mask-composite", "exclude"],
  ]));
  if (drawOverlay || siteTexture) {
    const pseudo = materialOverlay(pattern, glass, true).map(field => {
      const separator = field.indexOf(":");
      return [field.slice(0, separator), field.slice(separator + 1)];
    });
    if (drawOverlay) {
      if (opaque) pseudo.push(["opacity", "min(var(--as-material-opacity,1),.22)"]);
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
    includeReadability ? readabilityCSS(appearance.typography, selector, styles(important), defaultHighlightName, true) : "",
  ].filter(Boolean).join("\n");
}

export function appearanceCSS(value, {
  root = ":root", surfaces = {}, detectedSurfaces = {}, assetURL = () => null, bundledURL = bundledAssetURL,
  important = false, slideIndex = 0, includeBackground = true, includeRoot = true, websiteLayout = false, websiteTextures,
  backgroundSelector = "[data-as-background]", backgroundPosition = "fixed", decorative = !important,
  highlightName = defaultHighlightName, dashboard = false,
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
        preserveBox: detected && !websiteLayout, dashboard,
      }));
    }
  }
  if (imageVars.size) result.push(rule(root, Array.from(imageVars)));
  return result.filter(Boolean).join("\n");
}
