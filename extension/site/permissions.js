import { permissionOrigins, websiteURL } from './profiles.js';
import { api as webext } from '../core/browser.js';

/** Must run during the originating extension UI gesture. */
export function requestProfileAccess(profile) {
  const origins = permissionOrigins(profile);
  if (!origins.length) return Promise.resolve(false);
  return webext.permissions.request({ origins });
}

export function hasProfileAccess(profile) {
  const origins = permissionOrigins(profile);
  if (!origins.length) return Promise.resolve(false);
  return webext.permissions.contains({ origins });
}

export function hasWebsiteAccess(value) {
  const url = websiteURL(value);
  if (!url) return Promise.resolve(false);
  return webext.permissions.contains({ origins: [`${url.protocol}//${url.hostname}/*`] });
}

export async function grantedOrigins() {
  const { origins = [] } = await webext.permissions.getAll();
  return origins.slice().sort();
}

export function revokeOrigin(origin) {
  return webext.permissions.remove({ origins: [origin] });
}

export async function activeTab() {
  const [tab] = await webext.tabs.query({ active: true, currentWindow: true });
  return tab ?? null;
}
