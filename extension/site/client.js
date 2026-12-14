import { api as webext } from '../core/browser.js';

async function send(action, fields = {}) {
  const response = await webext.runtime.sendMessage({ channel: 'as-studio', action, ...fields });
  if (!response?.ok) throw new Error(response?.error ?? 'Website customization is unavailable.');
  return response.result;
}

export function previewWebsite(tabId, profile) {
  return send('preview', { tabId, profile });
}

export function clearWebsitePreview(tabId) {
  return send('clear-preview', { tabId });
}

export function pickElement(tabId) {
  return send('pick', { tabId });
}

export function refreshWebsites() {
  return send('refresh');
}

export function clearWebsiteStyles() {
  return send('clear-all');
}

export function stepWebsiteSlideshow(tabId, offset) {
  return send('step', { tabId, offset });
}
