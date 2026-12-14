// SPDX-License-Identifier: GPL-3.0-only

export function bundledAssetURL(path) {
  return new URL(`../assets/${path}`, import.meta.url).href;
}

const imageData = /^data:image\/(?:webp|png|jpeg|avif|gif);base64,[a-z\d+/]+=*$/i;
const fontData = /^data:(?:font\/woff2?|application\/(?:font-woff|x-font-woff|octet-stream));base64,[a-z\d+/]+=*$/i;
const assetBase = new URL("../assets/", import.meta.url);

function resourceURL(value, { font = false, trusted = false } = {}) {
  if (typeof value !== "string" || !value.length) return null;
  if (value.startsWith("data:")) return (font ? fontData : imageData).test(value) ? value : null;
  try {
    const url = new URL(value);
    // Only extension-created object URLs and packaged asset paths are expected.
    if (url.protocol === "blob:" && ["chrome-extension:", "moz-extension:"].includes(assetBase.protocol)) {
      const source = new URL(url.pathname);
      return source.protocol === assetBase.protocol && source.host === assetBase.host ? url.href : null;
    }
    if (!trusted || url.protocol !== assetBase.protocol || url.host !== assetBase.host) return null;
    return url.pathname.startsWith(assetBase.pathname) ? url.href : null;
  } catch {
    return null;
  }
}

export function cssImageURL(value, trusted = false) {
  const url = resourceURL(value, { trusted });
  return url ? `url(${JSON.stringify(url)})` : "none";
}

export function cssFontURL(value, trusted = false) {
  const url = resourceURL(value, { font: true, trusted });
  return url ? `url(${JSON.stringify(url)})` : "none";
}
