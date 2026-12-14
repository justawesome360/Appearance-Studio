import { getAsset, importAssets, isAssetId, readAssetURL, referencedAssets, replaceAssetReferences } from './assets.js';
import { isId, isRecord, normalizeLayout, normalizePreset, normalizeState } from './state.js';
import { normalizeProfile, permissionOrigins } from '../site/profiles.js';
import { validateCSS } from './css-security.js';

const format = 'appearance-studio';
const version = 1;
const fileLimit = 310 * 1024 * 1024;
const assetCountLimit = 1500;
const kinds = ['backup', 'theme', 'profile', 'layout'];
const fail = reason => { throw new Error('Invalid Appearance Studio file. ' + reason); };

function checkTree(input) {
  let count = 0;
  function visit(value, depth) {
    if (++count > 180_000 || depth > 32) fail('The configuration exceeds its complexity limit.');
    if (!value || typeof value !== 'object') return;
    for (const [key, entry] of Object.entries(value)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key)) fail('A reserved key was found.');
      visit(entry, depth + 1);
    }
  }
  visit(input, 0);
}

function profilePayload(value, disable) {
  if (!isRecord(value) || !isId(value.id) || typeof value.name !== 'string' ||
      !['global', 'domain', 'subdomains', 'url-prefix', 'url'].includes(value.kind) ||
      typeof value.pattern !== 'string' ||
      (value.appearance != null && !isRecord(value.appearance))) {
    fail('A website profile is malformed.');
  }
  if (value.css !== undefined && typeof value.css !== 'string') fail('A profile has invalid CSS.');
  if (value.css) {
    const css = validateCSS(value.css);
    if (!css.ok) fail(css.error);
  }
  const result = normalizeProfile(value);
  if (!permissionOrigins(result).length) fail('A website profile needs a valid site address.');
  return { ...result, enabled: disable ? false : result.enabled };
}

function checkedPayload(kind, value, disable = false) {
  if (!isRecord(value)) fail('The settings are missing.');
  switch (kind) {
    case 'theme':
      if (!isId(value.id) || typeof value.name !== 'string' || !isRecord(value.appearance)) {
        fail('The theme needs an ID, name, and appearance.');
      }
      return normalizePreset(value);
    case 'profile':
      return profilePayload(value, disable);
    case 'layout':
      if (!isId(value.id) || typeof value.name !== 'string' || !Array.isArray(value.order)) {
        fail('The layout needs an ID, name, and section order.');
      }
      return normalizeLayout(value);
    case 'backup': {
      let migrated = value;
      if (value.version === 0) {
        migrated = {
          ...value,
          profiles: value.profiles ?? value.websiteProfiles,
          themes: value.themes ?? value.presets ?? [],
          ui: value.ui ?? { dashboard: value.dashboardAppearance, popup: value.popupAppearance },
        };
      }
      if (![0, 1].includes(migrated.version) || !Array.isArray(migrated.profiles) ||
          !Array.isArray(migrated.themes) || !isRecord(migrated.ui)) {
        fail('The backup contains invalid settings.');
      }
      return normalizeState({
        ...migrated,
        themes: migrated.themes.map(theme => checkedPayload('theme', theme)),
        profiles: migrated.profiles.map(profile => profilePayload(profile, disable)),
      });
    }
    default:
      return fail('The file type is unsupported.');
  }
}

export async function createTransfer(kind, value) {
  const payload = checkedPayload(kind, value);
  const assets = [];
  for (const id of referencedAssets(payload)) {
    const record = await getAsset(id);
    if (!record) throw new Error('An image or font used by these settings is unavailable. Select a replacement before exporting.');
    assets.push({ id, name: record.name, url: await readAssetURL(id) });
  }
  return { format, version, kind, payload, assets };
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function exportFile(kind, value) {
  const file = await createTransfer(kind, value);
  downloadBlob(new Blob([JSON.stringify(file)], { type: 'application/json' }),
    `appearance-studio-${kind}.json`);
}

function validateTransfer(text) {
  if (typeof text !== 'string' || text.length > fileLimit) fail('The file exceeds 310 MiB.');
  let source;
  try {
    source = JSON.parse(text);
  } catch {
    fail('The file does not contain valid JSON.');
  }
  checkTree(source);
  if (!isRecord(source) || source.format !== format || ![0, version].includes(source.version) ||
      !kinds.includes(source.kind) || !Array.isArray(source.assets) || source.assets.length > assetCountLimit) {
    fail('The file format or version is unsupported.');
  }
  const payload = checkedPayload(source.kind, source.payload, true);
  const assets = new Map();
  const needed = referencedAssets(payload);
  for (const record of source.assets) {
    if (!isRecord(record) || !isAssetId(record.id) || typeof record.url !== 'string' ||
        assets.has(record.id) || !needed.has(record.id)) {
      fail('The asset inventory is invalid.');
    }
    assets.set(record.id, record);
  }
  if (assets.size !== needed.size) fail('The file is missing an image or font.');
  return { kind: source.kind, payload, assets };
}

async function restoreTransfer({ kind, payload, assets }) {
  const replacements = await importAssets(assets.values());
  return { kind, payload: replaceAssetReferences(payload, replacements) };
}

export async function parseTransfer(text) {
  return restoreTransfer(validateTransfer(text));
}

export async function prepareImport(file) {
  if (!(file instanceof Blob) || !file.size || file.size > fileLimit) fail('Choose a JSON file up to 310 MiB.');
  const transfer = validateTransfer(await file.text());
  return { kind: transfer.kind, restore: () => restoreTransfer(transfer) };
}
