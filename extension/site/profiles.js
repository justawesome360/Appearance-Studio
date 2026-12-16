import { normalizeAppearance } from '../core/appearance.js';
import { normalizeSchedule } from '../core/schedule.js';

const kinds = ['global', 'subdomains', 'domain', 'url-prefix', 'url'];
const idPattern = /^[a-zA-Z0-9_-]{1,100}$/;
const hostnamePattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const selectorCompound = /^(?:[a-z][a-z0-9-]{0,39})?(?:[.#][a-zA-Z_-][a-zA-Z0-9_-]{0,79}){0,6}(?::nth-of-type\([1-9][0-9]{0,5}\))?$/;

export function safeSelector(value) {
  if (typeof value !== 'string' || value.length > 720) return '';
  const selector = value.trim().replace(/\s*>\s*/g, ' > ').replace(/\s+/g, ' ');
  const compounds = selector.split(' > ').flatMap(part => part.split(' '));
  return compounds.length <= 20 && compounds.every(part => part && selectorCompound.test(part)) ? selector : '';
}

function validId(value) {
  return typeof value === 'string' && idPattern.test(value);
}

export function websiteURL(value) {
  if (typeof value !== 'string' || value.length > 8192) return null;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

export function websiteHostname(url) {
  return url.hostname.replace(/\.$/, '');
}

export function isWebsitePaused(state, url) {
  return state.pausedSites?.includes(websiteHostname(url)) === true;
}

function normalizedHost(value) {
  if (!value || /[/@?#\\%:\[\]\s]/.test(value)) return '';
  const host = websiteURL(`https://${value}`)?.hostname.replace(/\.$/, '') ?? '';
  return host.length <= 253 && hostnamePattern.test(host) ? host : '';
}

export function normalizeRule(value = {}) {
  const kind = kinds.includes(value?.kind) ? value.kind : 'domain';
  const text = typeof value?.pattern === 'string' ? value.pattern.trim() : '';
  let pattern = '';
  if (kind === 'domain' || kind === 'subdomains') pattern = normalizedHost(text);
  if (kind === 'url-prefix' || kind === 'url') pattern = websiteURL(text)?.href ?? '';
  return { kind, pattern };
}

export function matchPattern(rule, value) {
  const url = websiteURL(value);
  if (!url || !rule) return false;
  if (rule.kind === 'global') return true;
  if (!rule.pattern) return false;
  const hostname = websiteHostname(url);
  if (rule.kind === 'domain') return hostname === rule.pattern;
  if (rule.kind === 'subdomains') return hostname === rule.pattern || hostname.endsWith(`.${rule.pattern}`);
  if (rule.kind === 'url') {
    if (url.href === rule.pattern) return true;
    return !rule.pattern.includes('#') && url.href.split('#', 1)[0] === rule.pattern;
  }
  if (rule.kind === 'url-prefix') {
    const prefix = websiteURL(rule.pattern);
    return prefix !== null && prefix.origin === url.origin && url.href.startsWith(prefix.href);
  }
  return false;
}

export function matchProfiles(profiles, url) {
  return profiles
    .filter(profile => profile.enabled && matchPattern(profile, url)
      && !profile.exclusions.some(rule => matchPattern(rule, url)))
    .sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind) || a.pattern.length - b.pattern.length);
}

export function permissionOrigins(profile) {
  const { kind, pattern } = normalizeRule(profile);
  if (kind === 'global') return ['http://*/*', 'https://*/*'];
  if (!pattern) return [];
  if (kind === 'domain' || kind === 'subdomains') {
    const host = kind === 'subdomains' ? `*.${pattern}` : pattern;
    return [`http://${host}/*`, `https://${host}/*`];
  }
  const url = websiteURL(pattern);
  return url ? [`${url.protocol}//${url.hostname}/*`] : [];
}

export function normalizeProfile(value, fallbackId = 'profile') {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const id = validId(source.id) ? source.id : fallbackId;
  const name = typeof source.name === 'string' ? source.name.trim().slice(0, 80) : '';
  const elements = Array.isArray(source.elements) ? source.elements.slice(0, 40) : [];
  const exclusions = Array.isArray(source.exclusions) ? source.exclusions.slice(0, 60) : [];
  return {
    id,
    name: name || 'Untitled site',
    ...normalizeRule(source),
    exclusions: exclusions.map(normalizeRule).filter(rule => rule.kind === 'global' || rule.pattern),
    enabled: source.enabled !== false,
    appearanceEnabled: source.appearanceEnabled !== false && source.appearance !== null,
    websiteLayout: source.websiteLayout === true,
    appearance: normalizeAppearance(source.appearance),
    css: typeof source.css === 'string' && source.css.length <= 100_000 ? source.css : '',
    elements: elements.flatMap((element, index) => {
      const selector = safeSelector(element?.selector);
      return selector ? [{
        id: validId(element.id) ? element.id : `element-${index + 1}`,
        selector,
        appearance: normalizeAppearance(element.appearance),
      }] : [];
    }),
    icon: typeof source.icon === 'string' ? source.icon.trim().slice(0, 120) : '',
    schedule: normalizeSchedule(source.schedule),
  };
}

export function normalizeProfiles(value) {
  if (!Array.isArray(value)) return [];
  const ids = new Set();
  return value.slice(0, 200).map((entry, index) => {
    const profile = normalizeProfile(entry, `profile-${index + 1}`);
    let suffix = 1;
    const originalId = profile.id;
    while (ids.has(profile.id)) profile.id = `${originalId.slice(0, 90)}-${suffix++}`;
    ids.add(profile.id);
    return profile;
  });
}

export function createProfile(overrides = {}) {
  return normalizeProfile({ name: 'New profile', kind: 'domain', ...overrides }, crypto.randomUUID());
}
