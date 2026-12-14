// SPDX-License-Identifier: GPL-3.0-only
import { normalizeAppearance, surfaceGlass } from "./appearance-model.js";
import { bundledAssetURL, cssImageURL } from "./assets-css.js";
import { materialOverlay, materialPattern, rgba } from "./materials.js";

export function backgroundMaterial(appearance) {
  if (!appearance.background.glassOverlay) return null;
  const material = surfaceGlass(appearance, "main");
  return material.finish !== "off" && material.intensity > 0 && material.transparency < 100 ? material : null;
}

function wallpaper(appearance, assetURL, bundledURL, slideIndex) {
  const { background } = appearance;
  if (background.mode === "slideshow") {
    const id = background.slides[slideIndex];
    return id ? cssImageURL(assetURL(id)) : "none";
  }
  if (background.mode === "image" || background.mode === "texture") {
    if (background.image) {
      const url = cssImageURL(assetURL(background.image));
      if (url !== "none") return url;
    }
    return background.wallpaper ? cssImageURL(bundledURL(`themes/${background.wallpaper}.webp`), true) : "none";
  }
  if (background.mode === "gradient") {
    return `linear-gradient(${background.angle}deg,var(--as-background,${appearance.colors.background}),${background.color2})`;
  }
  return "none";
}

export function backgroundCSS(value, {
  selector = "[data-as-background]", assetURL = () => null, bundledURL = bundledAssetURL,
  slides = [0, null], activeLayer = 0, important = false, position = "fixed",
} = {}) {
  const appearance = normalizeAppearance(value);
  const { background, colors } = appearance;
  const glass = backgroundMaterial(appearance);
  const renderMaterial = glass && materialPattern(glass, { dark: appearance.scheme === "dark", assetURL, bundledURL });
  const scope = `:is(${selector})`;
  const declarations = fields => fields.map(field => `${field}${important ? " !important" : ""};`).join("");
  const rule = (target, fields) => `${target}{${declarations(fields)}}`;

  if (background.mode === "original" && !renderMaterial) return rule(scope, ["display:none"]);

  const base = [
    "display:block", `position:${position === "absolute" || background.attachment === "scroll" ? "absolute" : "fixed"}`,
    "inset:0", "z-index:-1", "isolation:isolate", "overflow:hidden", "pointer-events:none",
    `background-color:${background.mode === "original" ? "transparent" : `var(--as-background,${colors.background})`}`,
  ];
  const size = background.size === "stretch" ? "100% 100%" : background.size === "original" ? "auto" : background.size;
  const repeat = background.mode === "texture" && background.repeat === "no-repeat" ? "repeat" : background.repeat;
  const filters = `brightness(${background.brightness}%) contrast(${background.contrast}%) saturate(${background.saturation}%) hue-rotate(${background.hue}deg) blur(${background.blur}px)`;
  const children = [0, 1].map(index => {
    const initial = slides[index] == null ? "none" : wallpaper(appearance, assetURL, bundledURL, slides[index]);
    const image = background.mode === "slideshow" ? `var(--as-wallpaper-url,${initial})` : initial;
    return rule(`${scope}>[data-as-wallpaper="${index}"]`, [
      "display:block", "position:absolute", `inset:-${background.blur * 1.8}px`,
      "pointer-events:none",
      `opacity:calc(var(--as-wallpaper-opacity,${index === activeLayer ? 1 : 0}) * ${background.opacity / 100})`,
      `background-image:${image}`, `background-size:${size}`,
      `background-position:${background.position}`, `background-repeat:${repeat}`,
      `filter:${filters}`, `transition:opacity ${background.fade}ms ease`,
    ]);
  });
  const overlay = background.overlayOpacity ? rule(`${scope}::before`, [
    "content:\"\"", "position:absolute", "z-index:1", "inset:0", "pointer-events:none",
    `background:${rgba(background.overlay, background.overlayOpacity / 100)}`,
  ]) : "";
  const material = renderMaterial ? rule(`${scope}::after`, materialOverlay(renderMaterial, glass)) : "";
  return [
    rule(scope, base), ...children, overlay, material,
    `@media(prefers-reduced-motion:reduce){${rule(`${scope} > [data-as-wallpaper]`, ["transition:none"])}}`,
  ].join("\n");
}

function slideOrder(length, shuffle) {
  const order = Array.from({ length }, (_, index) => index);
  if (!shuffle) return order;
  for (let index = length - 1; index > 0; index--) {
    const selected = Math.floor(Math.random() * (index + 1));
    [order[index], order[selected]] = [order[selected], order[index]];
  }
  return order;
}

export function mountSlideshow(layer, value, { assetURL = async () => null } = {}) {
  const { background } = normalizeAppearance(value);
  const frames = [layer?.querySelector('[data-as-wallpaper="0"]'), layer?.querySelector('[data-as-wallpaper="1"]')];
  if (background.mode !== "slideshow" || !background.slides.length || frames.some(frame => !frame)) {
    const noop = () => {};
    return { previous: noop, next: noop, destroy: noop };
  }
  const page = layer.ownerDocument;
  const order = slideOrder(background.slides.length, background.shuffle);
  let timer;
  let active = 1;
  let pendingIndex = 0;
  let request = 0;
  let disposed = false;

  function schedule() {
    clearTimeout(timer);
    if (!disposed && order.length > 1 && !page.hidden) {
      timer = setTimeout(() => void move(1), background.interval * 1000);
    }
  }

  async function show(nextIndex) {
    clearTimeout(timer);
    const current = ++request;
    try {
      const url = cssImageURL(await assetURL(background.slides[order[nextIndex]]));
      if (disposed || request !== current || url === "none") return;
      const incoming = frames[1 - active];
      // The two frames retain only current and previous image URLs.
      incoming.style.setProperty("--as-wallpaper-url", url);
      incoming.style.setProperty("--as-wallpaper-opacity", "1");
      frames[active].style.setProperty("--as-wallpaper-opacity", "0");
      active = 1 - active;
    } catch {
      // Missing or invalid local images leave the current frame visible.
    } finally {
      if (request === current) schedule();
    }
  }

  function move(offset) {
    if (disposed) return;
    pendingIndex = ((pendingIndex + offset) % order.length + order.length) % order.length;
    return show(pendingIndex);
  }

  page.addEventListener("visibilitychange", schedule);
  void show(0);
  return {
    previous: () => move(-1), next: () => move(1),
    destroy() {
      disposed = true;
      clearTimeout(timer);
      page.removeEventListener("visibilitychange", schedule);
      for (const frame of frames) {
        frame.style.removeProperty("--as-wallpaper-url");
        frame.style.removeProperty("--as-wallpaper-opacity");
      }
    },
  };
}
