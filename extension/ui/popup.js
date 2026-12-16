import { api } from '../core/browser.js';
import { defaultAppearance } from '../core/appearance.js';
import { getState, saveState, subscribeState } from '../core/state.js';
import { resolveAppearance, observeSchedule } from '../core/schedule.js';
import { bundledThemes, findBundledTheme } from '../core/themes.js';
import { activeTab, hasWebsiteAccess, requestProfileAccess } from '../site/permissions.js';
import { createProfile, isWebsitePaused, matchProfiles, matchPattern, websiteHostname, websiteURL } from '../site/profiles.js';
import { applyAppearance } from './appearance-preview.js';
import { stepWebsiteSlideshow } from '../site/client.js';
import { actions, button, message } from './dom.js';

const toggle = document.querySelector('#global-toggle');
const title = document.querySelector('#site-title');
const summary = document.querySelector('#site-summary');
const enable = document.querySelector('#enable-site');
const pause = document.querySelector('#pause-site');
const status = document.querySelector('#popup-status');
const buttonLabel = enable.lastChild;
const slideControls = actions(
  button('Previous wallpaper', () => run(() => stepWebsiteSlideshow(tab.id, -1)), { symbol: 'chevron_left' }),
  button('Next wallpaper', () => run(() => stepWebsiteSlideshow(tab.id, 1)), { symbol: 'chevron_right' }),
);
slideControls.hidden = true;
enable.after(slideControls);
let state;
let tab;
let url;
let buttonAction;
let renderId = 0;
let appearanceKey = '';
let cleanupAppearance;

function showStatus(text = '') {
  status.textContent = text;
}

async function run(action) {
  showStatus();
  try {
    await action();
  } catch (error) {
    showStatus(message(error));
  }
}

function openDashboard(route) {
  const dashboard = new URL(api.runtime.getURL('ui/dashboard.html'));
  if (Number.isInteger(tab?.id)) dashboard.searchParams.set('tab', tab.id);
  dashboard.hash = route;
  return api.tabs.create({ url: dashboard.href });
}

async function renderAppearance() {
  const target = state.ui.syncPopup ? 'dashboard' : 'popup';
  const appearance = resolveAppearance(state.ui[target], state.ui[`${target}Schedule`],
    [...bundledThemes, ...state.themes], matchMedia('(prefers-color-scheme: dark)').matches);
  const key = JSON.stringify(appearance);
  if (appearanceKey === key) return;
  appearanceKey = key;
  if (key === JSON.stringify(defaultAppearance)) {
    cleanupAppearance?.();
    cleanupAppearance = undefined;
    return;
  }
  const cleanup = await applyAppearance(appearance, { target: 'popup' });
  if (appearanceKey !== key) cleanup();
  else cleanupAppearance = cleanup;
}

function setButton(text, action) {
  buttonLabel.textContent = text;
  buttonAction = action;
  enable.disabled = !action;
}

function buildProfile() {
  return createProfile({
    name: url.hostname,
    kind: 'domain',
    pattern: url.hostname,
    appearance: findBundledTheme('bundled-frutiger-aero')?.appearance,
  });
}

async function grant(profile) {
  if (!await requestProfileAccess(profile)) {
    showStatus('Website access was declined.');
    return;
  }
  state = await saveState(current => {
    const existing = current.profiles.find(item => item.id === profile.id);
    return {
      enabled: true,
      profiles: existing
        ? current.profiles.map(item => item.id === profile.id ? { ...item, enabled: true } : item)
        : [...current.profiles, { ...profile, enabled: true }],
    };
  });
  await draw();
}

function forExactHost(profile) {
  return profile.kind === 'domain' && profile.pattern === websiteHostname(url);
}

async function setSitePaused(paused) {
  const host = websiteHostname(url);
  state = await saveState(current => ({ pausedSites: paused
    ? [...current.pausedSites, host] : current.pausedSites.filter(item => item !== host),
  }));
  await draw();
}

async function draw() {
  const revision = ++renderId;
  toggle.checked = state.enabled;
  slideControls.hidden = true;
  pause.hidden = !url || isWebsitePaused(state, url);
  const rendering = renderAppearance();
  if (!url) {
    title.textContent = 'This page is unavailable';
    summary.textContent = 'Open a website to apply its appearance profile.';
    setButton('Website access unavailable', null);
    await rendering;
    return;
  }
  title.textContent = url.hostname;
  if (isWebsitePaused(state, url)) {
    summary.textContent = 'Styling is paused on this site.';
    setButton('Resume on this site', () => setSitePaused(false));
    await rendering;
    return;
  }
  const matching = matchProfiles(state.profiles, url.href);
  const granted = await hasWebsiteAccess(url.href);
  if (revision !== renderId) return;
  const active = granted ? matching.at(-1) : undefined;
  const direct = state.profiles.filter(profile => forExactHost(profile) && !profile.exclusions.some(exclusion => matchPattern(exclusion, url.href))).at(-1);
  if (active && state.enabled) {
    summary.textContent = `${active.name} is active`;
    const appearance = resolveAppearance(active.appearance, active.schedule, [...bundledThemes, ...state.themes],
      matchMedia('(prefers-color-scheme: dark)').matches);
    slideControls.hidden = !(active.appearanceEnabled && appearance.background.mode === 'slideshow'
      && appearance.background.slides.length > 1);
    setButton('Edit website appearance', () => openDashboard(`appearance?profile=${encodeURIComponent(active.id)}`));
  } else if (!state.enabled && active) {
    summary.textContent = 'Styling is paused for all websites.';
    setButton('Resume for all websites', async () => {
      state = await saveState({ enabled: true });
      await draw();
    });
  } else {
    if (revision !== renderId) return;
    const profile = direct ?? buildProfile();
    summary.textContent = direct ? 'Enable the saved website profile.' : 'Start with Frutiger Aero and customize it in the Dashboard.';
    setButton('Enable styling for this site', () => grant(profile));
  }
  await rendering;
}

toggle.addEventListener('change', () => run(async () => {
  state = await saveState({ enabled: toggle.checked });
  await draw();
}));

enable.addEventListener('click', () => {
  if (!buttonAction) return;
  enable.disabled = true;
  run(buttonAction).finally(() => {
    if (buttonAction) enable.disabled = false;
  });
});

pause.addEventListener('click', () => run(() => setSitePaused(true)));
document.querySelector('#open-dashboard').addEventListener('click', () => run(() => openDashboard('overview')));
document.querySelector('#popup-privacy').addEventListener('click', event => {
  event.preventDefault();
  run(() => openDashboard('privacy'));
});

run(async () => {
  [state, tab] = await Promise.all([getState(), activeTab()]);
  url = websiteURL(tab?.url);
  await draw();
  const schedule = observeSchedule(() => run(renderAppearance), () => [state.ui.dashboardSchedule, state.ui.popupSchedule]);
  subscribeState(next => {
    state = next;
    schedule.update(() => [state.ui.dashboardSchedule, state.ui.popupSchedule]);
    run(draw);
  });
});
