import { findBundledTheme } from './themes.js';

const idPattern = /^[a-z0-9_][a-z0-9_-]{0,79}$/i;
const id = value => typeof value === 'string' && idPattern.test(value) ? value : null;
const clockTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function normalizeSchedule(value) {
  const entries = new Map();
  if (Array.isArray(value?.entries)) {
    for (const entry of value.entries.slice(0, 96)) {
      const themeId = id(entry?.themeId);
      if (typeof entry?.time === 'string' && clockTime.test(entry.time) && themeId) {
        entries.set(entry.time, { time: entry.time, themeId });
      }
    }
  }
  const until = value?.override?.until;
  const overrideId = id(value?.override?.themeId);
  return {
    mode: ['manual', 'system', 'scheduled'].includes(value?.mode) ? value.mode : 'manual',
    manual: id(value?.manual),
    light: id(value?.light),
    dark: id(value?.dark),
    entries: [...entries.values()].sort((left, right) => left.time.localeCompare(right.time)),
    override: overrideId && Number.isSafeInteger(until) && until > 0 && until < 8.64e15
      ? { themeId: overrideId, until } : null,
  };
}

// Adapted from Work & Away's activeAppearancePreset daily wraparound.
export function resolveAppearance(fallback, schedule, themes = [], dark = false, now = new Date()) {
  const config = normalizeSchedule(schedule);
  let selected;
  if (config.override?.until > now.getTime()) {
    selected = config.override.themeId;
  } else if (config.mode === 'manual') {
    selected = config.manual;
  } else if (config.mode === 'system') {
    selected = dark ? config.dark : config.light;
  } else if (config.mode === 'scheduled' && config.entries.length) {
    const time = [now.getHours(), now.getMinutes()].map(part => String(part).padStart(2, '0')).join(':');
    selected = (config.entries.findLast(entry => entry.time <= time) ?? config.entries.at(-1)).themeId;
  }
  if (!selected) return fallback;
  return themes.find(theme => theme.id === selected)?.appearance ?? findBundledTheme(selected)?.appearance ?? fallback;
}

export function nextSwitch(schedules, now = new Date()) {
  let next = Infinity;
  for (const schedule of schedules) {
    const config = normalizeSchedule(schedule);
    if (config.override?.until > now.getTime()) next = Math.min(next, config.override.until);
    if (config.mode !== 'scheduled') continue;
    for (const entry of config.entries) {
      const [hours, minutes] = entry.time.split(':').map(Number);
      const date = new Date(now);
      date.setHours(hours, minutes, 0, 0);
      if (date <= now) {
        date.setDate(date.getDate() + 1);
        date.setHours(hours, minutes, 0, 0);
      }
      next = Math.min(next, date.getTime());
    }
  }
  return Number.isFinite(next) ? next : null;
}

// Open extension documents refresh on the actual next transition, focus, and
// visibility changes. Website documents instead use the background alarm.
export function observeSchedule(onChange, schedules = []) {
  const preference = matchMedia('(prefers-color-scheme: dark)');
  let timer;
  let current = schedules;
  const plan = () => {
    clearTimeout(timer);
    const next = nextSwitch(typeof current === 'function' ? current() : current);
    if (next && !document.hidden) {
      timer = setTimeout(refresh, Math.min(2_147_483_647, Math.max(25, next - Date.now() + 25)));
    }
  };
  const refresh = () => {
    plan();
    if (!document.hidden) onChange(preference.matches);
  };
  preference.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('focus', refresh);
  plan();
  const cleanup = () => {
    clearTimeout(timer);
    preference.removeEventListener('change', refresh);
    document.removeEventListener('visibilitychange', refresh);
    window.removeEventListener('focus', refresh);
  };
  cleanup.update = next => {
    current = next;
    plan();
  };
  return cleanup;
}
