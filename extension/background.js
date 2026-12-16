import { api } from './core/browser.js';
import { getState, stateKey } from './core/state.js';
import { readAssetURL } from './core/assets.js';
import { nextSwitch } from './core/schedule.js';
import { validateCSS } from './core/css-security.js';
import { hasWebsiteAccess } from './site/permissions.js';
import { isWebsitePaused, matchPattern, normalizeProfile, websiteURL } from './site/profiles.js';
import { renderWebsite, selectionFor } from './site/render.js';

const alarmName = 'appearance-studio-theme-switch';
const previews = new Map();
const jobs = new Map();
const picking = new Set();
const previewDuration = 180_000;
let refreshGeneration = 0;

function fail(error) {
  return { ok: false, error };
}

function success(result = null) {
  return { ok: true, result };
}

function sendToTab(id, action, fields = {}) {
  return api.tabs.sendMessage(id, { channel: 'as-bridge', action, ...fields }, { frameId: 0 })
    .catch(() => null);
}

async function allowedTab(tabId) {
  let tab;
  try {
    tab = await api.tabs.get(tabId);
  } catch {
    return null;
  }
  const url = websiteURL(tab.url);
  if (!url || !await hasWebsiteAccess(url.href)) return null;
  return { tab, url };
}

async function ensureBridge(tabId) {
  const existing = await sendToTab(tabId, 'status');
  if (existing) return existing;
  try {
    await api.scripting.executeScript({
      target: { tabId }, files: ['core/text-highlight.js', 'site/discovery.js', 'site/bridge.js'],
    });
  } catch {
    return null;
  }
  return sendToTab(tabId, 'status');
}

function checkPreview(tabId, href) {
  const preview = previews.get(tabId);
  if (!preview) return null;
  if (preview.href === href && preview.until > Date.now()) return preview;
  previews.delete(tabId);
  return null;
}

async function update(tabId, alreadyLoadedState) {
  const allowed = await allowedTab(tabId);
  if (!allowed) {
    previews.delete(tabId);
    await sendToTab(tabId, 'clear');
    return success(false);
  }
  const { url } = allowed;
  const state = alreadyLoadedState ?? await getState();
  if (isWebsitePaused(state, url)) {
    previews.delete(tabId);
    await sendToTab(tabId, 'clear');
    return success(false);
  }
  const preview = checkPreview(tabId, url.href);
  if (!selectionFor(state, url, false, preview?.profile).active.length) {
    if (!picking.has(tabId)) await sendToTab(tabId, 'clear');
    return success(false);
  }
  const bridge = await ensureBridge(tabId);
  if (!bridge || bridge.url !== url.href) return fail('The browser cannot customize this document yet.');
  const configuration = await renderWebsite(state, url, bridge.dark === true, preview?.profile);
  if ((await allowedTab(tabId))?.url.href !== url.href) {
    await sendToTab(tabId, 'clear');
    return fail('The active page or permission changed during customization.');
  }
  const response = await sendToTab(tabId, 'apply', {
    ...configuration, url: url.href, previewUntil: preview?.until ?? null,
  });
  return response?.ok ? success(true) : fail(response?.error ?? 'The browser could not apply this appearance.');
}

function refreshTab(tabId, state) {
  const previous = jobs.get(tabId);
  const task = (previous ?? Promise.resolve()).catch(() => {}).then(() => {
    if (jobs.get(tabId) !== task) return success(false);
    return update(tabId, state);
  });
  jobs.set(tabId, task);
  const release = () => {
    if (jobs.get(tabId) === task) jobs.delete(tabId);
  };
  task.then(release, release);
  return task;
}

async function planAlarm(state) {
  const next = nextSwitch(state.enabled ? state.profiles.filter(profile => profile.enabled).map(profile => profile.schedule) : []);
  if (next === null) {
    await api.alarms.clear(alarmName);
    return;
  }
  await api.alarms.create(alarmName, { when: next });
}

async function refreshAll() {
  const generation = ++refreshGeneration;
  const [tabs, state] = await Promise.all([api.tabs.query({}), getState()]);
  if (generation !== refreshGeneration) return;
  await Promise.allSettled([planAlarm(state), ...tabs.map(tab => refreshTab(tab.id, state))]);
}

async function clearAll() {
  refreshGeneration += 1;
  previews.clear();
  const tabs = await api.tabs.query({});
  await Promise.allSettled(tabs.map(async tab => {
    const pending = jobs.get(tab.id);
    jobs.delete(tab.id);
    if (pending) await pending.catch(() => {});
    await sendToTab(tab.id, 'clear');
  }));
  return success();
}

async function startPicker(tabId, ownerId) {
  const allowed = await allowedTab(tabId);
  if (!allowed) return fail('Allow this website before opening the element picker.');
  if (isWebsitePaused(await getState(), allowed.url)) return fail('Resume styling for this site from the toolbar popup first.');
  if (!await ensureBridge(tabId)) return fail('The browser prevents customization on this page.');
  let chosen;
  picking.add(tabId);
  try {
    await api.tabs.update(tabId, { active: true });
    chosen = await sendToTab(tabId, 'pick');
  } catch {
    return fail('The selected tab is unavailable.');
  } finally {
    picking.delete(tabId);
  }
  if (ownerId !== undefined && ownerId !== tabId) {
    try {
      const target = await api.tabs.get(tabId);
      if (target.active) await api.tabs.update(ownerId, { active: true });
    } catch {
      // The dashboard or target may have closed while the picker was active.
    }
  }
  silent(refreshTab(tabId));
  return chosen?.ok ? success(chosen.selector) : fail('The element picker was closed.');
}

async function handleStudio(message, sender) {
  if (message.action === 'refresh') {
    await refreshAll();
    return success();
  }
  if (message.action === 'clear-all') return clearAll();
  const tabId = message.tabId;
  if (!Number.isInteger(tabId) || tabId < 0) return fail('Select a website tab first.');
  if (message.action === 'clear-preview') {
    previews.delete(tabId);
    return refreshTab(tabId);
  }
  if (message.action === 'preview') {
    const raw = message.profile;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('The draft profile is invalid.');
    if (typeof raw.css === 'string' && raw.css) {
      const check = validateCSS(raw.css);
      if (!check.ok) return fail(check.error);
    }
    const allowed = await allowedTab(tabId);
    if (!allowed) return fail('Allow this website before previewing its appearance.');
    const profile = normalizeProfile({ ...raw, enabled: true });
    if (!matchPattern(profile, allowed.url.href)
      || profile.exclusions.some(rule => matchPattern(rule, allowed.url.href))) {
      return fail('The draft profile does not match this tab.');
    }
    const state = await getState();
    if (!state.enabled) return fail('Turn on website customization before previewing.');
    if (isWebsitePaused(state, allowed.url)) return fail('Resume styling for this site from the toolbar popup first.');
    previews.set(tabId, {
      owner: sender.tab?.id, profile, href: allowed.url.href, until: Date.now() + previewDuration,
    });
    return refreshTab(tabId);
  }
  if (message.action === 'pick') return startPicker(tabId, sender.tab?.id);
  if (message.action === 'step') {
    if (message.offset !== 1 && message.offset !== -1) return fail('Invalid slideshow direction.');
    if (!await allowedTab(tabId)) return fail('Allow this website first.');
    const result = await sendToTab(tabId, 'step', { offset: message.offset });
    return result?.ok ? success(result.result) : fail('There is no active slideshow on this tab.');
  }
  return fail('Unknown studio command.');
}

async function handlePage(message, sender) {
  const id = sender.tab.id;
  if (message.action === 'synchronize') return refreshTab(id);
  if (message.action !== 'slide' || typeof message.id !== 'string'
    || !/^img-[a-f0-9]{64}$/.test(message.id) || typeof message.dark !== 'boolean') {
    return fail('Invalid page request.');
  }
  const allowed = await allowedTab(id);
  const senderURL = websiteURL(sender.url);
  if (!allowed || allowed.url.origin !== senderURL.origin) return fail('Website access has ended.');
  const state = await getState();
  const preview = checkPreview(id, allowed.url.href);
  const { appearance } = selectionFor(state, allowed.url, message.dark, preview?.profile);
  const background = appearance?.background;
  if (background?.mode !== 'slideshow' || !background.slides.includes(message.id)) {
    return fail('This slideshow does not include the requested image.');
  }
  const asset = await readAssetURL(message.id);
  if ((await allowedTab(id))?.url.href !== allowed.url.href) {
    return fail('The active page or permission changed during customization.');
  }
  return success(asset);
}

api.runtime.onMessage.addListener((message, sender, respond) => {
  if (!message || sender.id !== api.runtime.id) return false;
  const studio = message.channel === 'as-studio' && sender.url?.startsWith(api.runtime.getURL(''));
  const page = message.channel === 'as-page' && sender.frameId === 0
    && Number.isInteger(sender.tab?.id) && websiteURL(sender.url);
  if (!studio && !page) return false;
  const operation = studio ? handleStudio(message, sender) : handlePage(message, sender);
  operation.then(respond, () => respond(fail('Website customization could not be completed.')));
  return true;
});

function silent(operation) {
  void operation.catch(() => {});
}

api.tabs.onUpdated.addListener((id, changeInfo) => {
  if (changeInfo.url || changeInfo.status === 'complete') silent(refreshTab(id));
});
api.tabs.onActivated.addListener(({ tabId }) => silent(refreshTab(tabId)));
api.tabs.onRemoved.addListener(id => {
  previews.delete(id);
  picking.delete(id);
  for (const [target, preview] of previews) {
    if (preview.owner !== id) continue;
    previews.delete(target);
    silent(refreshTab(target));
  }
});
api.permissions.onAdded.addListener(() => silent(refreshAll()));
api.permissions.onRemoved.addListener(() => silent(refreshAll()));
api.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && Object.hasOwn(changes, stateKey)) silent(refreshAll());
});
api.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === alarmName) silent(refreshAll());
});
api.runtime.onStartup.addListener(() => silent(refreshAll()));
api.runtime.onInstalled.addListener(() => silent(refreshAll()));
