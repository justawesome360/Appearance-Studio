// Raster preparation and palette extraction adapt Work & Away's image-assets.js.
// See NOTICE.md for the upstream revision and licensing details.
import { api } from './browser.js';

export const imageLimit = 16 * 1024 * 1024;
export const fontLimit = 2 * 1024 * 1024;
const storageLimit = 220 * 1024 * 1024;
const idPattern = /^(img|font)-[a-f0-9]{64}$/;
const imageTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
const fontTypes = new Set(['font/woff', 'font/woff2']);
const bundledPaths = /^(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(webp|png|woff2?)$/i;
const bundledTypes = { webp: 'image/webp', png: 'image/png', woff: 'font/woff', woff2: 'font/woff2' };
let database;

export const isAssetId = value => typeof value === 'string' && idPattern.test(value);

function db() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('appearance-studio-assets', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('assets', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error => {
    database = undefined;
    throw error;
  });
  return database;
}

async function transact(mode, work) {
  const connection = await db();
  return new Promise((resolve, reject) => {
    const transaction = connection.transaction('assets', mode);
    const request = work(transaction.objectStore('assets'));
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onabort = () => reject(transaction.error ?? new Error('Asset storage was interrupted.'));
  });
}

async function binaryId(blob, prefix) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
  return prefix + '-' + Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('');
}

function dataURL(blob) {
  if (typeof FileReader === 'undefined') {
    return blob.arrayBuffer().then(buffer => {
      const bytes = new Uint8Array(buffer);
      const parts = [];
      for (let offset = 0; offset < bytes.length; offset += 24_576) {
        parts.push(btoa(String.fromCharCode(...bytes.subarray(offset, offset + 24_576))));
      }
      return 'data:' + blob.type + ';base64,' + parts.join('');
    });
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function getAsset(id) {
  return isAssetId(id) ? (await transact('readonly', table => table.get(id))) ?? null : null;
}

export async function readAssetURL(id) {
  const record = await getAsset(id);
  return record ? dataURL(record.blob) : null;
}

const bundledCache = new Map();

export async function readBundledURL(path) {
  const matched = typeof path === 'string' && bundledPaths.exec(path);
  const type = matched && bundledTypes[matched[1].toLowerCase()];
  if (!type) return null;
  if (!bundledCache.has(path)) {
    if (bundledCache.size >= 8) bundledCache.delete(bundledCache.keys().next().value);
    const url = api?.runtime?.getURL('assets/' + path) ?? new URL('../assets/' + path, import.meta.url);
    bundledCache.set(path, fetch(url).then(response => {
      if (!response.ok) return null;
      return response.arrayBuffer().then(bytes => dataURL(new Blob([bytes], { type })));
    }).catch(() => null));
  }
  return bundledCache.get(path);
}

function checkDimensions(width, height) {
  if (width < 1 || height < 1 || width > 12_000 || height > 12_000 || width * height > 36_000_000) {
    throw new Error('Choose an image with at most 36 million pixels and dimensions up to 12,000 pixels.');
  }
}

async function inspectImage(file) {
  if (!(file instanceof Blob) || !file.size || file.size > imageLimit) {
    throw new Error('Choose a PNG, JPEG, or WebP image up to 16 MiB.');
  }
  const view = new DataView(await file.arrayBuffer());
  const length = view.byteLength;
  if (length >= 24 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a &&
      view.getUint32(12) === 0x49484452) {
    checkDimensions(view.getUint32(16), view.getUint32(20));
    return;
  }
  if (length >= 30 && view.getUint32(0) === 0x52494646 && view.getUint32(8) === 0x57454250) {
    const tag = view.getUint32(12);
    if (tag === 0x56503858) {
      const dimension = offset => 1 + view.getUint8(offset) + 256 * view.getUint8(offset + 1) +
        65536 * view.getUint8(offset + 2);
      checkDimensions(dimension(24), dimension(27));
      return;
    }
    if (tag === 0x5650384c && view.getUint8(20) === 0x2f) {
      const dimensions = view.getUint32(21, true);
      checkDimensions((dimensions & 0x3fff) + 1, ((dimensions >>> 14) & 0x3fff) + 1);
      return;
    }
    if (tag === 0x56503820 && view.getUint8(23) === 0x9d && view.getUint16(24) === 0x012a) {
      checkDimensions(view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
      return;
    }
  }
  if (length >= 5 && view.getUint16(0) === 0xffd8) {
    for (let offset = 2; offset + 4 < length && view.getUint8(offset) === 0xff;) {
      while (offset + 1 < length && view.getUint8(offset + 1) === 0xff) offset++;
      if (offset + 4 >= length) break;
      const marker = view.getUint8(offset + 1);
      if (marker === 0xda || marker === 0xd9) break;
      const size = view.getUint16(offset + 2);
      if (size < 2 || offset + 2 + size > length) break;
      if (size >= 8 && marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        checkDimensions(view.getUint16(offset + 7), view.getUint16(offset + 5));
        return;
      }
      offset += size + 2;
    }
  }
  throw new Error('The file does not have a valid PNG, JPEG, or WebP header.');
}

async function bitmapFrom(file) {
  await inspectImage(file);
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('The browser could not decode this image.');
  });
  try {
    checkDimensions(bitmap.width, bitmap.height);
    return bitmap;
  } catch (error) {
    bitmap.close();
    throw error;
  }
}

function makeCanvas(width, height) {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

async function prepareImage(file) {
  const bitmap = await bitmapFrom(file);
  try {
    const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height));
    const canvas = makeCanvas(Math.max(1, Math.round(bitmap.width * scale)),
      Math.max(1, Math.round(bitmap.height * scale)));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const options = { type: 'image/webp', quality: 0.88 };
    const blob = !canvas.convertToBlob
      ? await new Promise(resolve => canvas.toBlob(resolve, options.type, options.quality))
      : await canvas.convertToBlob(options);
    if (!blob?.size || blob.size > imageLimit || !imageTypes.has(blob.type)) {
      throw new Error('The image could not be optimized. Try a smaller image.');
    }
    return blob;
  } finally {
    bitmap.close();
  }
}

async function prepareFont(file) {
  if (!(file instanceof Blob) || file.size < 44 || file.size > fontLimit) {
    throw new Error('Choose a WOFF or WOFF2 file up to 2 MiB.');
  }
  const bytes = await file.arrayBuffer();
  const header = new DataView(bytes);
  const tag = header.getUint32(0);
  const type = tag === 0x774f4646 ? 'font/woff' : tag === 0x774f4632 ? 'font/woff2' : null;
  if (!type || header.getUint32(8) !== file.size || header.getUint16(12) > 128 ||
      header.getUint32(16) > fontLimit * 8) {
    throw new Error('The file is not a supported WOFF or WOFF2 font.');
  }
  try {
    await new FontFace('AppearanceStudioLocalValidation', bytes).load();
  } catch {
    throw new Error('The browser rejected this font.');
  }
  return new Blob([bytes], { type });
}

export function assetLock(operation) {
  return globalThis.navigator?.locks
    ? navigator.locks.request('appearance-studio-assets', operation) : operation();
}

async function writeAssets(records) {
  const pending = new Map(records.map(record => [record.id, record]));
  if (!pending.size) return;
  await assetLock(async () => {
    let total = 0;
    await transact('readonly', table => {
      const request = table.openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        total += cursor.value.blob.size;
        pending.delete(cursor.key);
        cursor.continue();
      };
      return null;
    });
    for (const record of pending.values()) total += record.blob.size;
    if (total > storageLimit) {
      throw new Error('Local assets have reached the 220 MiB limit. Export your settings and remove unused assets.');
    }
    await transact('readwrite', table => {
      for (const record of pending.values()) table.add(record);
      return null;
    });
  });
}

async function buildRecord(blob, prefix, name) {
  const id = await binaryId(blob, prefix);
  return { id, name: String(name ?? 'Asset').slice(0, 140), blob };
}

async function saveBlob(blob, prefix, name) {
  const record = await buildRecord(blob, prefix, name);
  await writeAssets([record]);
  return record.id;
}

export async function storeImage(file) {
  return saveBlob(await prepareImage(file), 'img', file.name);
}

export async function storeFont(file) {
  return saveBlob(await prepareFont(file), 'font', file.name);
}

async function prepareImportedAsset({ id, name, url }) {
  if (!isAssetId(id) || typeof url !== 'string' || url.length > 4 * Math.ceil(imageLimit / 3) + 80) {
    throw new Error('The backup contains an invalid asset.');
  }
  const match = /^data:([a-z0-9/-]+);base64,([A-Za-z0-9+/=]+)$/.exec(url);
  const types = id.startsWith('img-') ? imageTypes : fontTypes;
  if (!match || !types.has(match[1])) throw new Error('The backup contains an unsupported asset format.');
  let bytes;
  try {
    bytes = typeof Uint8Array.fromBase64 === 'function' ? Uint8Array.fromBase64(match[2])
      : Uint8Array.from(atob(match[2]), value => value.charCodeAt(0));
  } catch {
    throw new Error('The backup contains malformed asset data.');
  }
  const blob = new Blob([bytes], { type: match[1] });
  const prefix = id.slice(0, id.indexOf('-'));
  if (id !== await binaryId(blob, prefix)) throw new Error('An asset failed its integrity check.');
  if (await getAsset(id)) return { sourceId: id, asset: null };
  const prepared = prefix === 'img' ? await prepareImage(blob) : await prepareFont(blob);
  return { sourceId: id, asset: await buildRecord(prepared, prefix, name) };
}

export async function importAssets(records) {
  const replacements = new Map();
  const assets = [];
  for (const record of records) {
    const { sourceId, asset } = await prepareImportedAsset(record);
    replacements.set(sourceId, asset?.id ?? sourceId);
    if (asset) assets.push(asset);
  }
  await writeAssets(assets);
  return replacements;
}

export async function clearAssets() {
  return assetLock(() => transact('readwrite', table => table.clear()));
}

const assetFields = new Set(['image', 'texture', 'font', 'icon']);

function* assetSlots(value) {
  if (!value || typeof value !== 'object') return;
  for (const [key, entry] of Object.entries(value)) {
    if (assetFields.has(key) && isAssetId(entry)) {
      yield [value, key];
    } else if (key === 'slides' && Array.isArray(entry)) {
      for (let index = 0; index < entry.length; index++) {
        if (isAssetId(entry[index])) yield [entry, index];
      }
    } else {
      yield* assetSlots(entry);
    }
  }
}

export function referencedAssets(value) {
  const ids = new Set();
  for (const [owner, key] of assetSlots(value)) ids.add(owner[key]);
  return ids;
}

export function replaceAssetReferences(value, replacements) {
  if (!replacements.size) return value;
  const copy = structuredClone(value);
  for (const [owner, key] of assetSlots(copy)) {
    owner[key] = replacements.get(owner[key]) ?? owner[key];
  }
  return copy;
}

export async function pruneAssets(keep) {
  return assetLock(() => transact('readwrite', table => {
    const request = table.openKeyCursor();
    let removed = 0;
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      if (!keep.has(cursor.key)) {
        table.delete(cursor.key);
        removed++;
      }
      cursor.continue();
    };
    return { get result() { return removed; } };
  }));
}

export async function extractPalette(file) {
  const bitmap = await bitmapFrom(file);
  try {
    const canvas = makeCanvas(48, 48);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0, 48, 48);
    const { data } = context.getImageData(0, 0, 48, 48);
    const buckets = new Map();
    for (let index = 0; index < data.length; index += 4) {
      if (data[index + 3] < 128) continue;
      const color = [data[index], data[index + 1], data[index + 2]];
      const key = color.map(channel => channel >> 5).join('/');
      const bucket = buckets.get(key) ?? { sum: [0, 0, 0], count: 0 };
      bucket.count++;
      color.forEach((channel, channelIndex) => { bucket.sum[channelIndex] += channel; });
      buckets.set(key, bucket);
    }
    const ranked = [...buckets.values()].sort((left, right) => right.count - left.count)
      .map(bucket => bucket.sum.map(channel => channel / bucket.count));
    if (!ranked.length) throw new Error('The image has no visible pixels.');
    const chosen = [];
    for (const color of ranked) {
      if (chosen.every(previous => Math.hypot(...color.map((channel, index) => channel - previous[index])) > 46)) {
        chosen.push(color);
      }
      if (chosen.length === 5) break;
    }
    while (chosen.length < 5) {
      const target = chosen.length % 2 ? 255 : 0;
      const mix = 0.12 + chosen.length * 0.1;
      chosen.push(ranked[0].map(channel => channel * (1 - mix) + target * mix));
    }
    return chosen.map(channels => '#' + channels.map(channel =>
      Math.round(channel).toString(16).padStart(2, '0')).join(''));
  } finally {
    bitmap.close();
  }
}
