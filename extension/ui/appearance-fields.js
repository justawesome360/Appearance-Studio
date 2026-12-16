import {
  colorLabels, dashboardSurfaceLabels, defaultAppearance, fontFamilies, glassFinishes, normalizeAppearance,
  surfaceBorder, surfaceCSS, surfaceGlass, surfaceLabels, textReadabilityOptions, usesTextBackground, wallpaperSlugs,
} from "../core/appearance.js";
import { defaultHighlightColor } from "../core/appearance-model.js";
import { extractPalette, getAsset, readAssetURL, storeFont, storeImage } from "../core/assets.js";
import { colorPresets } from "../core/palette.js";
import { bundledThemes } from "../core/themes.js";
import { action, choice, disclosure, el, field, grid, row, toggle } from "./editor-controls.js";

const backgroundModes = {
  original: "Keep original", solid: "Solid color", gradient: "Gradient",
  image: "Wallpaper", slideshow: "Slideshow", texture: "Texture",
};
const positions = {
  center: "Center", top: "Top", bottom: "Bottom", left: "Left", right: "Right",
  "top left": "Top left", "top right": "Top right", "bottom left": "Bottom left", "bottom right": "Bottom right",
};
const scales = { cover: "Cover", contain: "Contain", stretch: "Stretch", original: "Original size" };
const repeats = { "no-repeat": "No repeat", repeat: "Tile", "repeat-x": "Tile horizontally", "repeat-y": "Tile vertically" };
const wallOptions = {
  "": "Choose a bundled wallpaper",
  ...Object.fromEntries(wallpaperSlugs.map(id => [id, bundledThemes.find(theme => theme.wallpaper === id)?.name ?? id])),
};
const backgroundValues = [
  ["brightness", "Brightness", 0, 200, "%"],
  ["contrast", "Contrast", 0, 200, "%"],
  ["saturation", "Saturation", 0, 200, "%"],
  ["hue", "Hue rotation", 0, 360, "°"],
  ["blur", "Wallpaper blur", 0, 36, "px"],
  ["opacity", "Wallpaper opacity", 0, 100, "%"],
  ["overlayOpacity", "Overlay opacity", 0, 100, "%"],
];
const glassValues = [
  ["intensity", "Texture intensity", 0, 100, "%"],
  ["transparency", "Texture transparency", 0, 100, "%"],
  ["saturation", "Texture saturation", 0, 200, "%"],
  ["blur", "Texture blur", 0, 28, "px"],
  ["backdrop", "Backdrop blur", 0, 28, "px"],
  ["surfaceOpacity", "Surface opacity", 0, 100, "%"],
];
const borderValues = [
  ["width", "Outline width", 0, 6, "px"],
  ["radius", "Corner radius", 0, 48, "px"],
  ["glowStrength", "Glow strength", 0, 100, "%"],
  ["glowSpread", "Glow spread", 0, 40, "px"],
  ["innerShadow", "Inner shadow", 0, 40, "px"],
  ["outerShadow", "Outer shadow", 0, 40, "px"],
  ["shadowOpacity", "Shadow opacity", 0, 100, "%"],
  ["duration", "Transition time", 0, 1000, "ms", 20],
];
const typeValues = [
  ["size", "Font size", 10, 28, "px"],
  ["weight", "Font weight", 100, 900, "", 100],
  ["lineHeight", "Line height", 1, 2.6, "", .05],
  ["letterSpacing", "Letter spacing", -2, 8, "px", .1],
  ["padding", "Padding", 0, 48, "px"],
  ["margin", "Margin", 0, 48, "px"],
  ["gap", "Element spacing", 0, 48, "px"],
];
const highlightValues = [
  ["opacity", "Highlighter opacity", 0, 100, "%"],
  ["radius", "Highlighter corner radius", 0, 24, "px"],
  ["blur", "Highlighter backdrop blur", 0, 28, "px"],
  ["glass", "Highlighter glass sheen", 0, 100, "%"],
];
const textShadowValues = [
  ["x", "Shadow horizontal offset", -16, 16, "px"],
  ["y", "Shadow vertical offset", -16, 16, "px"],
  ["blur", "Shadow blur", 0, 24, "px"],
  ["opacity", "Shadow opacity", 0, 100, "%"],
];
const dashboardSurfaces = {
  ...Object.fromEntries(["sidebar", "nav", "panel", "card", "button", "input", "dialog", "toast"]
    .map(key => [key, surfaceLabels[key]])),
  ...dashboardSurfaceLabels,
  panel: "Settings panels",
  card: "Cards",
};
const imageAccept = "image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp";
let finishGroup = 0;

function ranges(definitions, values, write, resetGroup) {
  return definitions.map(([key, label, min, max, unit, step]) =>
    range(label, values[key], min, max, unit, step, value => write(key, value, key), resetGroup));
}

function range(label, value, min, max, unit, step = 1, update, resetGroup) {
  const slider = el("input");
  const number = el("input");
  slider.type = "range";
  number.type = "number";
  for (const node of [slider, number]) {
    node.min = min;
    node.max = max;
    node.step = step;
    node.value = value;
    node.setAttribute("aria-label", unit ? `${label} (${unit})` : label);
  }
  slider.addEventListener("input", () => {
    number.value = slider.value;
    update(slider.valueAsNumber);
  });
  slider.addEventListener("change", resetGroup);
  number.addEventListener("change", () => {
    const next = number.valueAsNumber;
    number.value = Number.isFinite(next) ? Math.min(max, Math.max(min, next)) : slider.value;
    slider.value = number.value;
    update(Number(number.value));
    resetGroup();
  });
  const wrapper = el("div", "editor-field");
  const labelText = unit ? `${label} (${unit})` : label;
  const controls = el("div", "editor-range");
  controls.append(slider, number);
  wrapper.append(el("span", "label", labelText), controls);
  return wrapper;
}

function color(label, value, update, { fallback, resetGroup = () => {} } = {}) {
  const box = el("div", "editor-field");
  const control = el("input");
  control.type = "color";
  control.value = value ?? fallback ?? "#78709a";
  control.setAttribute("aria-label", label);
  const hex = el("code", "", value ?? "Theme default");
  control.addEventListener("input", () => {
    hex.textContent = control.value;
    update(control.value);
  });
  control.addEventListener("change", resetGroup);
  const preview = el("div", "editor-color");
  preview.append(control, hex);
  if (fallback) preview.append(action("Reset", () => update(null, true), "editor-color-reset"));
  box.append(el("span", "label", label), preview);
  return box;
}

function picture(source, alt) {
  const image = el("img", "editor-asset-preview");
  image.alt = alt;
  image.loading = "lazy";
  if (source) image.src = source;
  return image;
}

function thumbnail(id, alt, report) {
  const image = picture(null, alt);
  readAssetURL(id).then(url => {
    if (url && image.isConnected) image.src = url;
  }).catch(() => report("This image could not be opened.", true));
  return image;
}

function chooseFiles(label, { accept, multiple, write, store, report }) {
  const picker = el("input");
  picker.type = "file";
  picker.hidden = true;
  picker.accept = accept;
  picker.multiple = Boolean(multiple);
  const button = action(label, () => picker.click());
  picker.addEventListener("change", async () => {
    const selected = [...picker.files];
    picker.value = "";
    if (!selected.length) return;
    if (multiple && selected.length > multiple) {
      report(`Choose up to ${multiple} more images.`, true);
      return;
    }
    button.disabled = true;
    report("Preparing local files…");
    try {
      const results = [];
      for (const file of selected) results.push(await store(file));
      write(multiple ? results : results[0]);
      report("");
    } catch (error) {
      report(error.message ?? "The local file could not be imported.", true);
    } finally {
      button.disabled = false;
    }
  });
  return row(button, picker);
}

function assetField(label, value, write, report, { font = false } = {}) {
  const holder = el("div", "editor-asset");
  holder.append(el("span", "label", label));
  if (value && !font) holder.append(thumbnail(value, label, report));
  if (value && font) holder.append(el("small", "muted", "Local font loaded"));
  const buttons = chooseFiles(value ? "Replace file" : font ? "Import WOFF or WOFF2" : "Choose image", {
    accept: font ? ".woff,.woff2,font/woff,font/woff2" : imageAccept,
    write, store: font ? storeFont : storeImage, report,
  });
  if (value) buttons.append(action("Remove", () => write(null)));
  holder.append(buttons);
  return holder;
}

function collectionPresets(apply) {
  const content = el("div", "editor-stack");
  for (const [label, presets] of Object.entries(colorPresets)) {
    const swatches = el("div", "editor-swatches");
    for (const preset of presets) {
      const button = action(preset.name, () => apply(preset), "editor-swatch");
      const sample = el("span", "editor-swatch-colors");
      sample.style.background = `linear-gradient(120deg, ${preset.accent} 48%, ${preset.canvasColor} 52%)`;
      sample.setAttribute("aria-hidden", "true");
      button.prepend(sample);
      swatches.append(button);
    }
    content.append(el("strong", "label", label), swatches);
  }
  return disclosure("Vibrant and pastel palettes", content);
}

function paletteFromImage(background, write, report) {
  const imageId = background.mode === "slideshow" ? background.slides[0] : background.image;
  const wallpaper = background.wallpaper;
  const controls = el("div", "editor-stack");
  if (!imageId && !wallpaper) return controls;
  const suggestions = el("div", "editor-stack");
  const suggest = action("Suggest colors from image", async () => {
    suggest.disabled = true;
    try {
      const stored = imageId ? await getAsset(imageId) : null;
      const blob = stored?.blob ?? (wallpaper ? await bundledBlob(wallpaper) : null);
      if (!blob) throw new Error("This wallpaper is unavailable.");
      const values = await extractPalette(blob);
      const roles = ["accent", "accent2", "background", "panel", "sidebar"];
      const picks = Object.fromEntries(roles.map((key, index) => [key, values[index]]).filter(([, value]) => value));
      suggestions.replaceChildren(
        grid(...Object.entries(picks).map(([key, value]) => color(colorLabels[key], value, next => { picks[key] = next; }))),
        row(action("Apply palette", () => { write({ ...picks }); suggestions.replaceChildren(); }, "primary")),
      );
      report("");
    } catch (error) {
      report(error.message ?? "No palette could be extracted.", true);
    } finally {
      suggest.disabled = false;
    }
  });
  controls.append(row(suggest), suggestions);
  return controls;
}

async function bundledBlob(slug) {
  const image = new Image();
  image.src = new URL(`../assets/themes/${slug}.webp`, import.meta.url).href;
  await image.decode();
  const canvas = el("canvas");
  canvas.width = 64;
  canvas.height = 64;
  canvas.getContext("2d").drawImage(image, 0, 0, 64, 64);
  return new Promise(resolve => canvas.toBlob(resolve, "image/png"));
}

function slidesField(background, write, report) {
  const container = el("div", "editor-stack");
  const slides = background.slides;
  container.append(el("div", "label", `Slideshow images (${slides.length}/24)`));
  if (slides.length) {
    const list = el("ol", "editor-slides");
    for (const [index, id] of slides.entries()) {
      const item = el("li", "editor-slide");
      const move = offset => {
        const next = [...slides];
        [next[index], next[index + offset]] = [next[index + offset], next[index]];
        write(next);
      };
      const earlier = action("↑", () => move(-1));
      const later = action("↓", () => move(1));
      const remove = action("×", () => write(slides.filter((_, i) => i !== index)));
      earlier.disabled = index === 0;
      later.disabled = index === slides.length - 1;
      earlier.setAttribute("aria-label", `Move image ${index + 1} earlier`);
      later.setAttribute("aria-label", `Move image ${index + 1} later`);
      remove.setAttribute("aria-label", `Remove image ${index + 1}`);
      item.append(thumbnail(id, `Slide ${index + 1}`, report), el("small", "", `Image ${index + 1}`), row(earlier, later, remove));
      list.append(item);
    }
    container.append(list);
  }
  if (slides.length < 24) container.append(chooseFiles("Add images", {
    accept: imageAccept,
    multiple: 24 - slides.length,
    write: ids => write([...slides, ...ids].slice(0, 24)),
    store: storeImage,
    report,
  }));
  return container;
}

function surfaceFinishes(appearance, current, write) {
  const grid = el("div", "editor-finish-grid");
  const style = el("style");
  const group = `as-finish-${++finishGroup}`;
  const rules = [];
  const buttons = new Map();
  for (const [key, label] of Object.entries(glassFinishes)) {
    const preview = el("span", "editor-finish-sample");
    preview.id = group + "-" + key;
    preview.setAttribute("aria-hidden", "true");
    if (key !== "off") {
      rules.push(surfaceCSS(normalizeAppearance({
        ...appearance,
        syncSurfaces: true,
        glass: { ...current, finish: key, surfaceOpacity: 70, tint: current.tint ?? appearance.colors.accent, tint2: current.tint2 ?? appearance.colors.accent2 },
      }), `#${preview.id}`, { name: "panel" }));
    }
    const button = action(label, () => {
      write(key);
      for (const [id, control] of buttons) control.setAttribute("aria-pressed", String(id === key));
    });
    button.setAttribute("aria-pressed", String(key === current.finish));
    button.prepend(preview);
    buttons.set(key, button);
    grid.append(button);
  }
  style.textContent = rules.join("\n");
  grid.append(style);
  return grid;
}

export function appearanceFields(appearance, options) {
  const { stage, updateGroup, resetGroup, report, activeSurface, selectSurface, currentAppearance, isElement = false } = options;
  const change = (scope, key, value, group = "", refresh = false) => updateGroup(scope, key, value, group, refresh);
  const bg = (key, value, group = "", refresh = false) => change("background", key, value, group, refresh);
  const border = (key, value, group = "", refresh = false) => change("border", key, value, group, refresh);
  const type = (key, value, group = "", refresh = false) => change("typography", key, value, group, refresh);
  const setColors = patch => {
    stage({ colors: { ...currentAppearance().colors, ...patch } }, "", true);
  };
  const liveColor = (scope, key, label, value, fallback) => color(
    label, value, (next, refresh) => change(scope, key, next, key, refresh), { fallback, resetGroup },
  );

  const colors = el("div", "editor-stack");
  colors.append(
    grid(
      field("Base palette", choice({ light: "Light", dark: "Dark", auto: "Device preference" }, appearance.scheme, scheme => {
        stage({ scheme, colors: normalizeAppearance({ scheme }).colors }, "", true);
      })),
      toggle("Use contrasting text and button labels", appearance.autoContrast, autoContrast => stage({ autoContrast })),
    ),
    grid(...Object.entries(colorLabels).map(([key, label]) => liveColor("colors", key, label, appearance.colors[key]))),
    collectionPresets(({ accent, canvasColor }) => setColors({ accent, button: accent, background: canvasColor })),
  );

  const background = appearance.background;
  const backgrounds = el("div", "editor-stack");
  backgrounds.append(grid(field("Background type", choice(backgroundModes, background.mode, value => bg("mode", value, "", true)))));
  if (!isElement) {
    backgrounds.append(
      toggle("Apply glass to the background", background.glassOverlay, value => bg("glassOverlay", value)),
      el("small", "muted", "Uses the Main background material. Cards and controls keep their own glass settings."),
    );
  }
  if (background.mode !== "original") {
    const colorFields = [liveColor("colors", "background", "Base color", appearance.colors.background)];
    if (background.mode === "gradient") colorFields.push(
      liveColor("background", "color2", "Second color", background.color2),
      range("Gradient angle", background.angle, 0, 360, "°", 1, value => bg("angle", value, "angle"), resetGroup),
    );
    backgrounds.append(grid(...colorFields));
  }
  if (background.mode === "image" || background.mode === "texture") {
    backgrounds.append(grid(
      field("Bundled wallpaper", choice(wallOptions, background.wallpaper, value => {
        stage({ background: { ...currentAppearance().background, wallpaper: value || null, image: null } }, "", true);
      })),
      assetField(background.mode === "texture" ? "Local texture" : "Local wallpaper", background.image, value => bg("image", value, "", true), report),
    ));
    if (background.wallpaper && !background.image) {
      backgrounds.append(picture(new URL(`../assets/themes/${background.wallpaper}.webp`, import.meta.url).href, "Bundled wallpaper"));
    }
  }
  if (background.mode === "slideshow") backgrounds.append(
    slidesField(background, value => bg("slides", value, "", true), report),
    grid(
      range("Interval", background.interval, 5, 3600, "seconds", 1, value => bg("interval", value, "interval"), resetGroup),
      range("Crossfade", background.fade, 0, 5000, "ms", 50, value => bg("fade", value, "fade"), resetGroup),
      toggle("Shuffle images", background.shuffle, value => bg("shuffle", value)),
    ),
  );
  if (["image", "slideshow", "texture"].includes(background.mode)) backgrounds.append(
    grid(
      field("Position", choice(positions, background.position, value => bg("position", value))),
      field("Scale", choice(scales, background.size, value => bg("size", value))),
      field("Repetition", choice(repeats, background.repeat, value => bg("repeat", value))),
      field("Attachment", choice({ fixed: "Fixed", scroll: "Scrolls with page" }, background.attachment, value => bg("attachment", value))),
      ...ranges(backgroundValues, background, bg, resetGroup),
      liveColor("background", "overlay", "Overlay color", background.overlay),
    ),
    paletteFromImage(background, setColors, report),
  );

  const material = el("div", "editor-stack");
  const selected = appearance.syncSurfaces || !activeSurface || isElement ? "default" : activeSurface;
  const surfaceChoices = { default: "Default material", ...(options.dashboard ? dashboardSurfaces : surfaceLabels) };
  const surfaceField = () => field("Surface", choice(surfaceChoices, selected, selectSurface));
  const glass = selected === "default" ? appearance.glass : surfaceGlass(appearance, selected);
  const writeGlass = (key, value, group = "", refresh = false) => {
    if (selected === "default") change("glass", key, value, group, refresh);
    else options.writeSurface(selected, key, value, group, refresh);
  };
  if (!isElement) {
    material.append(toggle(options.dashboard ? "Synchronize Dashboard panels" : "Synchronize all material surfaces",
      appearance.syncSurfaces, syncSurfaces => stage({ syncSurfaces }, "", true)));
    if (!appearance.syncSurfaces) {
      const controls = grid(surfaceField());
      if (selected !== "default" && appearance.surfaces[selected]) controls.append(row(action("Reset this surface", () => {
        const surfaces = { ...currentAppearance().surfaces };
        delete surfaces[selected];
        stage({ surfaces }, "", true);
      })));
      material.append(controls);
    }
  }
  if (options.dashboard) material.append(toggle("Keep Dashboard panels opaque",
    background.opaqueDashboardPanels, value => bg("opaqueDashboardPanels", value)));
  material.append(
    surfaceFinishes(appearance, glass, value => writeGlass("finish", value, "", true)),
    glass.finish === "custom" ? assetField("Custom glass image", glass.texture, value => writeGlass("texture", value, "", true), report) : el("span"),
    grid(
      ...ranges(glassValues, glass, writeGlass, resetGroup),
      ...[
        ["tint", "Primary tint", appearance.colors.accent],
        ["tint2", "Secondary tint", appearance.colors.accent2],
        ["shadow", "Material shadow", "#151028"],
        ["highlight", "Material highlight", "#ffffff"],
        ["color", "Surface color", appearance.colors.panel],
      ].map(([key, label, fallback]) => color(label, glass[key], (value, refresh) => writeGlass(key, value, key, refresh), { fallback, resetGroup })),
    ),
  );

  const borders = el("div", "editor-stack");
  const panelBorder = options.dashboard && selected !== "default";
  const borderStyle = panelBorder ? surfaceBorder(appearance, selected) : appearance.border;
  const writeBorder = (key, value, group = "", refresh = false) => {
    if (!panelBorder) border(key, value, group, refresh);
    else options.writeSurface(selected, "border", { ...currentAppearance().surfaces[selected]?.border, [key]: value }, group, refresh);
  };
  if (options.dashboard && !appearance.syncSurfaces) borders.append(grid(surfaceField()));
  borders.append(grid(
    field("Outline style", choice({ off: "None", outline: "Standard", glow: "Glowing", gradient: "Gradient" }, borderStyle.style, value => writeBorder("style", value))),
    color("Outline color", borderStyle.color, (value, refresh) => writeBorder("color", value, "color", refresh), { fallback: appearance.colors.border, resetGroup }),
    ...ranges(borderValues, borderStyle, writeBorder, resetGroup),
    color("Shadow color", borderStyle.shadowColor, value => writeBorder("shadowColor", value, "shadowColor"), { resetGroup }),
    ...[["pulse", "Animated glow"], ["highlight", "Glossy highlight"], ["hover", "Button hover effect"]]
      .map(([key, label]) => toggle(label, borderStyle[key], value => writeBorder(key, value))),
  ));

  const typography = el("div", "editor-stack");
  const text = appearance.typography;
  const textEffect = (effect, key, value, group = "", refresh = false) => type(effect,
    { ...currentAppearance().typography[effect], [key]: value }, group ? `${effect}.${group}` : "", refresh);
  const readability = grid(field("Text readability", choice(textReadabilityOptions,
    text.textReadability, value => type("textReadability", value, "", true))));
  if (text.textReadability.startsWith("outline-")) readability.append(
    ...ranges([["textOutlineWidth", "Text outline width", 0, 8, "px", .25]], text, type, resetGroup),
  );
  if (usesTextBackground(text)) {
    const highlight = (key, value, group, refresh) => textEffect("textHighlight", key, value, group, refresh);
    readability.append(
      color("Highlighter color", text.textHighlight.color, (value, refresh) => highlight("color", value, "color", refresh),
        { fallback: defaultHighlightColor(text), resetGroup }),
      ...ranges(highlightValues, text.textHighlight, highlight, resetGroup),
    );
    readability.append(el("small", "muted", "Lower highlighter opacity to see the backdrop blur."));
  }
  const shadow = (key, value, group, refresh) => textEffect("textShadow", key, value, group, refresh);
  readability.append(toggle("Drop shadow", text.textShadow.enabled, enabled => shadow("enabled", enabled, "", true)));
  if (text.textShadow.enabled && usesTextBackground(text)) readability.append(
    field("Shadow applies to", choice({ text: "Text", highlighter: "Highlighter" }, text.textShadow.target, value => shadow("target", value))),
  );
  if (text.textShadow.enabled) readability.append(
    color("Drop shadow color", text.textShadow.color, value => shadow("color", value, "color"), { resetGroup }),
    ...ranges(textShadowValues, text.textShadow, shadow, resetGroup),
  );
  typography.append(readability);
  typography.append(grid(
    field("Typeface", choice(fontFamilies, appearance.typography.family, value => type("family", value, "", true))),
    field("Density", choice({ compact: "Compact", comfortable: "Comfortable", spacious: "Spacious" }, appearance.typography.density, value => type("density", value))),
    ...ranges(typeValues, appearance.typography, type, resetGroup),
  ));
  if (appearance.typography.family === "custom") typography.append(
    assetField("Imported font", appearance.typography.font, value => type("font", value, "", true), report, { font: true }),
  );

  const groups = [
    ["Colors and palette", colors],
    ["Wallpaper and backgrounds", backgrounds],
    ["Glass and materials", material],
    ["Borders and lighting", borders],
    ["Typography and density", typography],
  ];
  return groups.map(([label, content], index) => {
    const section = disclosure(label, content, options.isOpen(label, index === 0));
    section.addEventListener("toggle", () => options.setOpen(label, section.open));
    return section;
  });
}

export { defaultAppearance };
