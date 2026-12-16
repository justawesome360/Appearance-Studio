import { appearanceCSS, dashboardSurfaceLabels, normalizeAppearance, surfaceGlass, surfaceLabels, usesTextBackground, usesTextBoxes } from "../core/appearance.js";
import { mountSlideshow } from "../core/background.js";
import { readAssetURL } from "../core/assets.js";
import { action, cssForEditors, el } from "./editor-controls.js";

const installed = new Map();
const textHighlight = globalThis[Symbol.for("appearance-studio.text-highlight")];
let sampleCount = 0;

async function prepareAssets(appearance) {
  const { background, typography, glass, surfaces } = appearance;
  const ids = new Set();
  if (background.mode === "image" || background.mode === "texture") ids.add(background.image);
  if (typography.family === "custom") ids.add(typography.font);
  if (glass.finish === "custom") ids.add(glass.texture);
  if (!appearance.syncSurfaces) {
    for (const name of Object.keys(surfaces)) {
      const material = surfaceGlass(appearance, name);
      if (material.finish === "custom") ids.add(material.texture);
    }
  }
  ids.delete(null);
  const entries = await Promise.all([...ids].map(async id => [id, await readAssetURL(id).catch(() => null)]));
  return new Map(entries);
}

function makeWallpaper() {
  const background = el("div");
  background.dataset.asBackground = "";
  background.setAttribute("aria-hidden", "true");
  for (const index of ["0", "1"]) {
    const wallpaper = el("div");
    wallpaper.dataset.asWallpaper = index;
    background.append(wallpaper);
  }
  return background;
}

function surfaceSelectors(scope, dashboard) {
  return Object.fromEntries(
    Object.keys(dashboard ? { ...surfaceLabels, ...dashboardSurfaceLabels } : surfaceLabels)
      .map(key => [key, `${scope} [data-as-surface="${key}"]`]),
  );
}

function setSurface(node, name) {
  node.dataset.asSurface = name;
  return node;
}

function configureSlideLayer(layer, appearance, assets) {
  if (appearance.background.mode !== "slideshow" || !appearance.background.slides.length) return null;
  return mountSlideshow(layer, appearance, {
    assetURL: async id => assets.get(id) ?? readAssetURL(id).catch(() => null),
  });
}

export async function applyAppearance(value, { target = "dashboard", scope = ":root", id = "as-ui-appearance", surfaces } = {}) {
  const appearance = normalizeAppearance(value);
  const previous = installed.get(id);
  const entry = {
    style: previous?.style ?? el("style"),
    layer: previous?.layer ?? makeWallpaper(),
    slideshow: previous?.slideshow ?? null,
    clearHighlight: previous?.clearHighlight ?? null,
  };
  installed.set(id, entry);
  const destroy = () => {
    if (installed.get(id) !== entry) return;
    entry.slideshow?.destroy();
    entry.clearHighlight?.();
    entry.style.remove();
    entry.layer.remove();
    installed.delete(id);
  };
  const assets = await prepareAssets(appearance);
  if (installed.get(id) !== entry) return destroy;
  entry.slideshow?.destroy();
  const parent = scope === ":root" ? document.body : document.querySelector(scope);
  if (!parent) {
    destroy();
    return destroy;
  }
  entry.layer.dataset.asUiLayer = id;
  entry.style.dataset.asAppearance = id;
  const dashboard = target === "dashboard";
  entry.style.textContent = appearanceCSS(appearance, {
    root: scope,
    surfaces: surfaces ?? surfaceSelectors(scope, dashboard),
    dashboard,
    assetURL: assetId => assets.get(assetId),
    backgroundPosition: target === "popup" ? "absolute" : appearance.background.attachment,
    backgroundSelector: `${scope} [data-as-ui-layer="${id}"]`,
  });
  if (!entry.style.isConnected) document.head.append(entry.style);
  if (entry.layer.parentNode !== parent) parent.prepend(entry.layer);
  entry.slideshow = configureSlideLayer(entry.layer, appearance, assets);
  entry.clearHighlight?.();
  entry.clearHighlight = usesTextBackground(appearance.typography)
    ? textHighlight.mount(parent, textHighlight.name, { boxes: usesTextBoxes(appearance.typography) }) : null;
  return destroy;
}

export function createAppearancePreview({ controls = true } = {}) {
  cssForEditors();
  const root = el("div", "editor-sample");
  root.id = `as-editor-preview-${++sampleCount}`;
  root.dataset.asTextPreview = "";
  root.setAttribute("aria-label", "Appearance preview");
  const scope = `#${root.id}`;
  const highlightName = `${root.id}-text`;
  const layer = makeWallpaper();

  const nav = setSurface(el("div", "editor-sample-nav"), "nav");
  nav.append(el("strong", "", "Dashboard"));
  const row = el("div", "editor-sample-content");
  const rail = setSurface(el("div", "editor-sample-rail"), "sidebar");
  for (const label of ["Overview", "Themes", "Settings"]) rail.append(el("div", "", label));
  const main = setSurface(el("div", "editor-sample-main"), "main");
  const panel = setSurface(el("div", "editor-sample-panel"), "panel");
  panel.append(
    el("h3", "", "Your space"),
    el("p", "", "A preview of colors, type, and materials."),
    setSurface(el("span", "editor-sample-tag", "Accent"), "button"),
  );
  main.append(panel, setSurface(el("div", "editor-sample-input", "Example input"), "input"));
  row.append(rail, main);
  root.append(layer, nav, row);

  const style = el("style");
  let revision = 0;
  let slideshow = null;
  let clearHighlight;
  const actions = el("div", "editor-preview-actions");
  actions.hidden = true;
  if (controls) {
    actions.append(
      action("Previous image", () => slideshow?.previous()),
      action("Next image", () => slideshow?.next()),
    );
  }
  return {
    root,
    actions,
    async update(value, { dashboard = false, surface = "panel" } = {}) {
      const current = ++revision;
      const appearance = normalizeAppearance(value);
      const assets = await prepareAssets(appearance);
      if (current !== revision || !root.isConnected) return;
      slideshow?.destroy();
      setSurface(nav, dashboard ? "topbar" : "nav");
      setSurface(panel, surface);
      style.textContent = appearanceCSS(appearance, {
        root: scope,
        surfaces: surfaceSelectors(scope, dashboard),
        dashboard,
        assetURL: id => assets.get(id),
        backgroundSelector: `${scope} > [data-as-background]`,
        backgroundPosition: "absolute",
        highlightName,
      });
      if (!style.isConnected) root.append(style);
      slideshow = configureSlideLayer(layer, appearance, assets);
      clearHighlight?.();
      clearHighlight = usesTextBackground(appearance.typography)
        ? textHighlight.mount(root, highlightName, { boxes: usesTextBoxes(appearance.typography) }) : null;
      actions.hidden = !controls || appearance.background.mode !== "slideshow" || appearance.background.slides.length < 2;
    },
    destroy() {
      ++revision;
      slideshow?.destroy();
      slideshow = null;
      clearHighlight?.();
      clearHighlight = null;
      style.remove();
    },
  };
}
