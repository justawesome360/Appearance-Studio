// SPDX-License-Identifier: GPL-3.0-only
import { hexColor, rgbChannels, luminance } from "./palette.js";

export const colorLabels = Object.freeze({
  accent: "Primary accent", accent2: "Secondary accent", background: "Background",
  panel: "Panel", sidebar: "Sidebar", text: "Primary text", secondary: "Secondary text",
  muted: "Muted text", link: "Link", button: "Button", input: "Input",
  border: "Border", selection: "Selection", success: "Success", warning: "Warning", error: "Error",
});

export const surfaceLabels = Object.freeze({
  main: "Main background", conversation: "Conversation", sidebar: "Sidebar", nav: "Navigation",
  panel: "Panel", card: "Card", user: "User messages", assistant: "Assistant messages",
  composer: "Composer", button: "Button", menu: "Menu", dialog: "Dialog", input: "Input",
  code: "Code block", toast: "Notification", tooltip: "Tooltip",
});

export const dashboardSurfaceLabels = Object.freeze({
  topbar: "Top bar", heading: "Page headings", preview: "Live preview and save panel",
  banner: "Overview banner", featured: "Featured themes panel", sites: "Website list panel",
});

export const dashboardSurfaceParents = Object.freeze({
  topbar: "nav", heading: "panel", preview: "panel", banner: "card", featured: "panel", sites: "panel",
});

export const glassFinishes = Object.freeze({
  off: "None", glossy: "Glossy", aero: "Aero", water: "Water", fluted: "Fluted Glass",
  rain: "Rain Glass", crystal: "Crystal", prism: "Prism Glass", space: "Space", aurora: "Aurora",
  wire: "Wire Glass", circuit: "Circuit Glass", metal: "Brushed Metal", plastic: "Glossy Plastic",
  pixel: "Retro Pixel", custom: "Custom Image",
});

export const fontFamilies = Object.freeze({
  system: "System sans-serif", geist: "Geist", serif: "DejaVu Serif",
  mono: "DejaVu Sans Mono", custom: "Imported font",
});

export const textReadabilityOptions = Object.freeze({
  off: "None",
  "outline-light": "White text with black outline",
  "outline-dark": "Black text with white outline",
  "background-light": "Light highlighter",
  "background-dark": "Dark highlighter",
});

export function usesTextBackground(typography) {
  return typography.textReadability === "background-light" || typography.textReadability === "background-dark";
}

export function usesTextBoxes(typography) {
  const { radius, blur, glass } = typography.textHighlight;
  return usesTextBackground(typography) && (radius > 0 || blur > 0 || glass > 0
    || (typography.textShadow.enabled && typography.textShadow.target === "highlighter"));
}

export function defaultHighlightColor(typography) {
  return typography.textReadability === "background-dark" ? "#000000" : "#ffffff";
}

export const wallpaperSlugs = Object.freeze([
  "alpine-topo", "art-deco", "blueprint", "chrome-millennium", "cyberpunk-district", "dark-aero", "dorfic",
  "frutiger-aero", "frutiger-aqua", "frutiger-aurora", "frutiger-eco", "frutiger-metro", "frutiger-night",
  "industrial-steel", "jelly-pop", "lime-circuit", "neon-spectrum", "paper-garden", "pixel-orchard",
  "porcelain-ink", "prism-studio", "risograph", "technozen", "terracotta-mosaic",
]);

const lightColors = {
  accent: "#6556bf", accent2: "#a649a2", background: "#f0edf8", panel: "#fffcff", sidebar: "#f0eafa",
  text: "#201936", secondary: "#4f4669", muted: "#675e7a", link: "#5741b2", button: "#6556bf",
  input: "#ffffff", border: "#d3c9e4", selection: "#ded3ff", success: "#167752", warning: "#815700",
  error: "#ad2757",
};

const darkColors = {
  accent: "#b5a8ff", accent2: "#eea0e4", background: "#181328", panel: "#28213f", sidebar: "#211a36",
  text: "#f9f3ff", secondary: "#e2d8f3", muted: "#bfb3d4", link: "#c5baff", button: "#b5a8ff",
  input: "#211a36", border: "#4a4065", selection: "#6750a4", success: "#75d8ac", warning: "#f4c271",
  error: "#ffabc3",
};

const modeOptions = ["original", "solid", "gradient", "image", "slideshow", "texture"];
const positionOptions = ["center", "top", "bottom", "left", "right", "top left", "top right", "bottom left", "bottom right"];
const sizeOptions = ["cover", "contain", "stretch", "original"];
const repeatOptions = ["no-repeat", "repeat", "repeat-x", "repeat-y"];
const attachmentOptions = ["fixed", "scroll"];
const densityOptions = ["compact", "comfortable", "spacious"];
const borderOptions = ["off", "outline", "glow", "gradient"];

const number = (value, min, max, fallback) => Number.isFinite(value)
  ? Math.min(max, Math.max(min, value))
  : fallback;
const choice = (value, options, fallback) => options.includes(value) ? value : fallback;
const boolean = (value, fallback) => typeof value === "boolean" ? value : fallback;
const record = value => value && typeof value === "object" && !Array.isArray(value) ? value : {};
const imageId = value => typeof value === "string" && /^img-[a-f\d]{64}$/.test(value) ? value : null;
const fontId = value => typeof value === "string" && /^font-[a-f\d]{64}$/.test(value) ? value : null;

function backgroundSettings(value) {
  const background = record(value);
  return {
    mode: choice(background.mode, modeOptions, "original"),
    image: imageId(background.image), wallpaper: choice(background.wallpaper, wallpaperSlugs, null),
    slides: Array.isArray(background.slides) ? background.slides.slice(0, 24).map(imageId).filter(Boolean) : [],
    interval: number(background.interval, 5, 3600, 30),
    fade: number(background.fade, 0, 5000, 700),
    shuffle: boolean(background.shuffle, false),
    position: choice(background.position, positionOptions, "center"),
    size: choice(background.size, sizeOptions, "cover"),
    repeat: choice(background.repeat, repeatOptions, "no-repeat"),
    attachment: choice(background.attachment, attachmentOptions, "fixed"),
    brightness: number(background.brightness, 0, 200, 100),
    contrast: number(background.contrast, 0, 200, 100),
    saturation: number(background.saturation, 0, 200, 100),
    hue: number(background.hue, 0, 360, 0),
    blur: number(background.blur, 0, 36, 0),
    opacity: number(background.opacity, 0, 100, 100),
    glassOverlay: boolean(background.glassOverlay, false),
    opaqueDashboardPanels: boolean(background.opaqueDashboardPanels, false),
    overlay: hexColor(background.overlay, "#141124"),
    overlayOpacity: number(background.overlayOpacity, 0, 100, 0),
    color2: hexColor(background.color2, "#bbd7fb"),
    angle: number(background.angle, 0, 360, 140),
  };
}

function glassSettings(value, fallback = {}) {
  const glass = record(value);
  const tint = key => Object.hasOwn(glass, key) ? hexColor(glass[key], null) : fallback[key] ?? null;
  return {
    finish: choice(glass.finish, Object.keys(glassFinishes), fallback.finish ?? "off"),
    intensity: number(glass.intensity, 0, 100, fallback.intensity ?? 75),
    transparency: number(glass.transparency, 0, 100, fallback.transparency ?? 20),
    saturation: number(glass.saturation, 0, 200, fallback.saturation ?? 100),
    blur: number(glass.blur, 0, 28, fallback.blur ?? 0),
    backdrop: number(glass.backdrop, 0, 28, fallback.backdrop ?? 0),
    surfaceOpacity: number(glass.surfaceOpacity, 0, 100, fallback.surfaceOpacity ?? 95),
    tint: tint("tint"), tint2: tint("tint2"), shadow: tint("shadow"),
    highlight: tint("highlight"), color: tint("color"),
    texture: Object.hasOwn(glass, "texture") ? imageId(glass.texture) : fallback.texture ?? null,
  };
}

function surfaceOverrides(value) {
  const surfaces = record(value);
  return Object.fromEntries(Object.keys({ ...surfaceLabels, ...dashboardSurfaceLabels })
    .filter(key => Object.hasOwn(surfaces, key))
    .map(key => {
      const input = record(surfaces[key]);
      const settings = glassSettings(input);
      const fields = Object.keys(settings).filter(field => Object.hasOwn(input, field));
      const result = Object.fromEntries(fields.map(field => [field, settings[field]]));
      const border = record(input.border);
      const borders = Object.entries(borderSettings(border)).filter(([field]) => Object.hasOwn(border, field));
      if (borders.length) result.border = Object.fromEntries(borders);
      return [key, result];
    }));
}

function borderSettings(value) {
  const border = record(value);
  return {
    style: choice(border.style, borderOptions, "outline"),
    width: number(border.width, 0, 6, 1),
    radius: number(border.radius, 0, 48, 16),
    color: hexColor(border.color, null),
    glowStrength: number(border.glowStrength, 0, 100, 75),
    glowSpread: number(border.glowSpread, 0, 40, 14),
    pulse: boolean(border.pulse, false),
    innerShadow: number(border.innerShadow, 0, 40, 0),
    outerShadow: number(border.outerShadow, 0, 40, 0),
    shadowOpacity: number(border.shadowOpacity, 0, 100, 24),
    shadowColor: hexColor(border.shadowColor, "#151028"),
    highlight: boolean(border.highlight, false),
    hover: boolean(border.hover, false),
    duration: number(border.duration, 0, 1000, 180),
  };
}

function typographySettings(value) {
  const typography = record(value);
  const highlight = record(typography.textHighlight);
  const shadow = record(typography.textShadow);
  const previousOutline = choice(typography.textOutline, ["light", "dark"], null);
  return {
    family: choice(typography.family, Object.keys(fontFamilies), "system"),
    font: fontId(typography.font),
    size: number(typography.size, 10, 28, 14),
    weight: number(typography.weight, 100, 900, 400),
    lineHeight: number(typography.lineHeight, 1, 2.6, 1.5),
    letterSpacing: number(typography.letterSpacing, -2, 8, 0),
    density: choice(typography.density, densityOptions, "comfortable"),
    padding: number(typography.padding, 0, 48, 16),
    margin: number(typography.margin, 0, 48, 0),
    gap: number(typography.gap, 0, 48, 16),
    textReadability: choice(typography.textReadability, Object.keys(textReadabilityOptions),
      previousOutline ? `outline-${previousOutline}` : "off"),
    textOutlineWidth: number(typography.textOutlineWidth, 0, 8, 2),
    textHighlight: {
      color: hexColor(highlight.color, null),
      opacity: number(highlight.opacity, 0, 100, 100),
      radius: number(highlight.radius, 0, 24, 0),
      blur: number(highlight.blur, 0, 28, 0),
      glass: number(highlight.glass, 0, 100, 0),
    },
    textShadow: {
      enabled: boolean(shadow.enabled, false),
      target: choice(shadow.target, ["text", "highlighter"], "text"),
      color: hexColor(shadow.color, "#000000"),
      opacity: number(shadow.opacity, 0, 100, 65),
      x: number(shadow.x, -16, 16, 0),
      y: number(shadow.y, -16, 16, 2),
      blur: number(shadow.blur, 0, 24, 4),
    },
  };
}

export function normalizeAppearance(value) {
  const appearance = record(value);
  const scheme = choice(appearance.scheme, ["light", "dark", "auto"], "light");
  const defaults = scheme === "dark" ? darkColors : lightColors;
  const colors = Object.fromEntries(Object.keys(colorLabels)
    .map(key => [key, hexColor(record(appearance.colors)[key], defaults[key])]));
  return {
    scheme, colors, autoContrast: boolean(appearance.autoContrast, true),
    background: backgroundSettings(appearance.background),
    glass: glassSettings(appearance.glass),
    syncSurfaces: boolean(appearance.syncSurfaces, true),
    surfaces: surfaceOverrides(appearance.surfaces),
    border: borderSettings(appearance.border),
    typography: typographySettings(appearance.typography),
  };
}

export const defaultAppearance = normalizeAppearance({});

export function surfaceGlass(appearance, name) {
  if (appearance.syncSurfaces) return appearance.glass;
  const inherited = glassSettings(appearance.surfaces[dashboardSurfaceParents[name]], appearance.glass);
  return glassSettings(appearance.surfaces[name], inherited);
}

export function surfaceBorder(appearance, name) {
  if (appearance.syncSurfaces) return appearance.border;
  return { ...appearance.border, ...appearance.surfaces[dashboardSurfaceParents[name]]?.border, ...appearance.surfaces[name]?.border };
}

// Pick the closer accessible ink while keeping a requested tone if it already meets AA.
export function readableInk(text, surface) {
  const textLight = luminance(rgbChannels(text));
  const fillLight = luminance(rgbChannels(surface));
  const ratio = (Math.max(textLight, fillLight) + .05) / (Math.min(textLight, fillLight) + .05);
  return ratio >= 4.5 ? text : fillLight < .179 ? "#ffffff" : "#000000";
}
