import { api } from './browser.js';
import { normalizeAppearance, defaultAppearance } from './appearance.js';
import { normalizeProfiles, websiteHostname, websiteURL } from '../site/profiles.js';
import { normalizeSchedule } from './schedule.js';
import { clearAssets, pruneAssets, referencedAssets } from './assets.js';

export const stateKey = 'appearanceStudio';
export const stateVersion = 1;
export const layoutSections = ['featured', 'sites'];
const idPattern = /^[a-z0-9_][a-z0-9_-]{0,79}$/i;
export const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const isId = value => typeof value === 'string' && idPattern.test(value);
const name = (value, fallback) => typeof value === 'string' && value.trim() ? value.trim().slice(0, 80) : fallback;

const defaultLayout = { id: 'studio-default', name: 'Dashboard', order: layoutSections, hidden: [], panels: {} };
const colorPattern = /^#[a-f0-9]{6}$/i;

export function normalizeLayout(value) {
  const givenOrder = Array.isArray(value?.order) ? value.order.filter(section => layoutSections.includes(section)) : [];
  const panels = {};
  for (const section of layoutSections) {
    const panel = value?.panels?.[section];
    if (!isRecord(panel)) continue;
    panels[section] = {
      color: typeof panel.color === 'string' && colorPattern.test(panel.color) ? panel.color : null,
      opacity: Number.isFinite(panel.opacity) ? Math.max(0, Math.min(100, panel.opacity)) : 100,
    };
  }
  const id = isId(value?.id) ? value.id : defaultLayout.id;
  return {
    id,
    name: id === defaultLayout.id && value?.name === 'Studio' ? defaultLayout.name : name(value?.name, 'Layout'),
    order: [...new Set([...givenOrder, ...layoutSections])],
    hidden: Array.isArray(value?.hidden)
      ? [...new Set(value.hidden.filter(section => layoutSections.includes(section)))] : [],
    panels,
  };
}

export function normalizePreset(value) {
  return {
    id: isId(value?.id) ? value.id : 'preset-' + crypto.randomUUID(),
    name: name(value?.name, 'Untitled theme'),
    appearance: normalizeAppearance(value?.appearance),
  };
}

export function createPreset(label, appearance = defaultAppearance) {
  return normalizePreset({ name: label, appearance });
}

function uniqueRecords(source, limit, normalize) {
  if (!Array.isArray(source)) return [];
  const keys = new Set();
  return source.slice(0, limit).flatMap(value => {
    if (!isRecord(value)) return [];
    const record = normalize(value);
    if (keys.has(record.id)) return [];
    keys.add(record.id);
    return [record];
  });
}

export function migrateState(value) {
  if (!isRecord(value)) return {};
  if (value.version === stateVersion) return value;
  if (value.version !== 0 && value.version !== undefined) {
    throw new Error('This configuration was written by an unsupported extension version.');
  }
  // Initial development exports stored the Dashboard and Popup appearances
  // at the top level. Preserve those appearances and existing profile IDs.
  return {
    ...value,
    version: stateVersion,
    profiles: value.profiles ?? value.websiteProfiles,
    themes: value.themes ?? value.presets,
    ui: value.ui ?? { dashboard: value.dashboardAppearance, popup: value.popupAppearance },
  };
}

function normalizePausedSites(sites) {
  if (!Array.isArray(sites)) return [];
  const hosts = sites.flatMap(host => {
    if (typeof host !== 'string' || !host || /[\s\/@?#\\%]/.test(host)) return [];
    const url = websiteURL(`https://${host}`);
    return url && !url.port ? [websiteHostname(url)] : [];
  });
  return [...new Set(hosts)];
}

export function normalizeState(input) {
  const value = migrateState(input);
  const layouts = uniqueRecords(value.layout?.presets, 40, normalizeLayout);
  if (!layouts.length) layouts.push(normalizeLayout(defaultLayout));
  const active = layouts.find(layout => layout.id === value.layout?.active) ?? layouts[0];
  return {
    version: stateVersion,
    enabled: value.enabled !== false,
    pausedSites: normalizePausedSites(value.pausedSites),
    profiles: normalizeProfiles(value.profiles),
    themes: uniqueRecords(value.themes, 160, normalizePreset),
    ui: {
      dashboard: normalizeAppearance(value.ui?.dashboard ?? defaultAppearance),
      popup: normalizeAppearance(value.ui?.popup ?? defaultAppearance),
      syncPopup: value.ui?.syncPopup !== false,
      dashboardSchedule: normalizeSchedule(value.ui?.dashboardSchedule),
      popupSchedule: normalizeSchedule(value.ui?.popupSchedule),
    },
    layout: { active: active.id, presets: layouts },
  };
}

function withStateLock(operation) {
  return globalThis.navigator?.locks
    ? navigator.locks.request('appearance-studio-state', operation) : operation();
}

export async function getState() {
  const result = await api.storage.local.get(stateKey);
  return normalizeState(result[stateKey]);
}

export async function saveState(patch) {
  return withStateLock(async () => {
    const current = await getState();
    const update = typeof patch === 'function' ? await patch(current) : patch;
    if (!isRecord(update)) throw new Error('The settings update is invalid.');
    const next = normalizeState({
      ...current,
      ...update,
      ui: { ...current.ui, ...update.ui },
      layout: { ...current.layout, ...update.layout },
    });
    await api.storage.local.set({ [stateKey]: next });
    return next;
  });
}

export function subscribeState(listener, onError = console.error) {
  const onChange = (changes, area) => {
    if (area !== 'local' || !Object.hasOwn(changes, stateKey)) return;
    try {
      listener(normalizeState(changes[stateKey].newValue));
    } catch (error) {
      onError(error);
    }
  };
  api.storage.onChanged.addListener(onChange);
  return () => api.storage.onChanged.removeListener(onChange);
}

export async function pruneUnusedAssets() {
  return withStateLock(async () => pruneAssets(referencedAssets(await getState())));
}

export async function resetState() {
  return withStateLock(async () => {
    await api.storage.local.set({ [stateKey]: { ...normalizeState(), enabled: false } });
    await api.runtime.sendMessage({ channel: 'as-studio', action: 'clear-all' }).catch(() => {});
    const { origins = [] } = await api.permissions.getAll();
    if (origins.length) await api.permissions.remove({ origins });
    await clearAssets();
    const next = normalizeState();
    await api.storage.local.set({ [stateKey]: next });
    return next;
  });
}
