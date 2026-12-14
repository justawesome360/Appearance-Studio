// SPDX-License-Identifier: GPL-3.0-only
// Glossy and Aero layers adapted from Work & Away's styles.css at revision e33fc67.
import { rgbChannels } from "./palette.js";
import { bundledAssetURL, cssImageURL } from "./assets-css.js";

const texturePositions = {
  water: "center", rain: "center", crystal: "right bottom", space: "55% 68%", aurora: "68% 84%",
};
const prism = (light, soft) =>
  `conic-gradient(from 35deg at 80% 25%,${light},#a7deff75,${soft},#cba3ff66,#ffdb9a72,${light})`;

export function rgba(color, alpha) {
  return `rgb(${rgbChannels(color).join(" ")} / ${Math.max(0, Math.min(1, alpha))})`;
}

function geometry(finish, light, soft, shadow) {
  switch (finish) {
    case "aero":
      return `radial-gradient(ellipse 112% 121% at 37% -39%,${light} 0 46%,${soft} 61%,${shadow} 64%,transparent 67%),radial-gradient(ellipse 112% 100% at 24% 131%,transparent 52%,${shadow} 55%,${soft} 58%,transparent 63%),radial-gradient(ellipse 99% 97% at 88% 126%,${soft} 10%,transparent 71%)`;
    case "fluted":
      return `repeating-linear-gradient(90deg,${shadow} 0 2px,${soft} 3px 6px,${light} 8px,${shadow} 10px 13px)`;
    case "prism":
      return prism(light, soft);
    case "wire":
      return `repeating-linear-gradient(45deg,transparent 0 10px,${shadow} 10px 12px,${soft} 12px 13px),repeating-linear-gradient(-45deg,transparent 0 10px,${shadow} 10px 12px,${soft} 12px 13px)`;
    case "circuit":
      return `radial-gradient(circle at 6px 6px,${light} 0 1px,transparent 2px) 0 0/24px 24px,repeating-linear-gradient(90deg,transparent 0 5px,${soft} 5px 6px,transparent 6px 20px,${shadow} 20px 22px,transparent 22px 24px),repeating-linear-gradient(0deg,transparent 0 5px,${soft} 5px 6px,transparent 6px 20px,${shadow} 20px 21px,transparent 21px 24px)`;
    case "metal":
      return `repeating-linear-gradient(0deg,transparent 0 2px,${shadow} 3px,${light} 4px),linear-gradient(111deg,${light},${shadow} 28%,${soft} 45%,${light} 59%,${shadow} 73%,${soft})`;
    case "plastic":
      return `linear-gradient(${light},${soft} 33%,${shadow} 48%,transparent 51%,${shadow} 83%,${light}),radial-gradient(ellipse at 14% 0%,${light},transparent 60%)`;
    case "pixel":
      return `repeating-conic-gradient(${soft} 0% 25%,transparent 0% 50%) 0 0/14px 14px,repeating-conic-gradient(${shadow} 0% 25%,transparent 0% 50%) 3px 4px/22px 22px`;
    default:
      return `linear-gradient(176deg,${light},transparent 16%),linear-gradient(145deg,${light},${soft} 29%,transparent 61%),linear-gradient(145deg,transparent 25%,${shadow} 49%,transparent 68%),linear-gradient(to top,${shadow},transparent 22%)`;
  }
}

export function materialPattern(glass, {
  dark = false, assetURL = () => null, bundledURL = bundledAssetURL,
  imageStyle = (id, bundled) => cssImageURL(bundled ? bundledURL(id) : assetURL(id), bundled),
} = {}) {
  const { finish, intensity, transparency, tint, tint2, highlight, shadow, texture } = glass;
  const strength = intensity * (100 - transparency) / 10000;
  if (finish === "off" || strength === 0) return null;

  const light = tint2 ?? highlight ?? tint ?? "#ffffff";
  const deep = (tint2 ? tint : null) ?? shadow ?? "#182643";
  const tuned = Boolean(tint || tint2);
  const alpha = dark && !tuned ? .43 : .78;
  const textureURL = finish === "custom" && texture
    ? imageStyle(texture, false)
    : Object.hasOwn(texturePositions, finish) ? imageStyle(`glass-${finish}.webp`, true) : "none";
  if (textureURL !== "none") {
    const position = texturePositions[finish] ?? "center";
    const placement = finish === "rain" ? `${position}/704px auto repeat` : `${position}/cover no-repeat`;
    const gradient = `linear-gradient(139deg,${deep} 4%,${light} 83%)`;
    const tintLayer = tuned ? `linear-gradient(139deg,${rgba(deep, .52 * strength)},${rgba(light, .34 * strength)}),` : "";
    return {
      backdrop: `${tintLayer}${textureURL} ${placement}`,
      pattern: tuned ? `${textureURL} ${placement},${gradient}` : `${textureURL} ${placement}`,
      mask: tuned ? `${textureURL} ${placement}` : "none",
      blend: tuned ? "luminosity, normal" : "normal",
      opacity: strength * (finish === "rain" ? .73 : .9),
    };
  }

  const pattern = factor => geometry(finish, rgba(light, alpha * factor),
    rgba(light, alpha * .45 * factor), rgba(deep, .38 * factor));
  return {
    backdrop: pattern(strength), pattern: pattern(1), mask: "none", blend: "normal", opacity: strength,
  };
}

export function materialOverlay(pattern, glass, transparentBase = false) {
  const radius = transparentBase ? "inherit" : "0";
  return [
    "content:\"\"", "position:absolute", "inset:0", "pointer-events:none",
    `z-index:${transparentBase ? -1 : 2}`, `border-radius:${radius}`,
    `background:${pattern.pattern}`, `mask:${pattern.mask}`, `background-blend-mode:${pattern.blend}`,
    `--as-material-opacity:${pattern.opacity}`, "opacity:var(--as-material-opacity)",
    `filter:saturate(${glass.saturation / 100}) blur(${glass.blur}px)`,
    `clip-path:inset(0 round ${transparentBase ? "var(--as-radius, 0px)" : "0px"})`,
  ];
}
