import { api } from '../core/browser.js';
import { defaultAppearance } from '../core/appearance.js';
import { getState, resetState, saveState, subscribeState } from '../core/state.js';
import { observeSchedule } from '../core/schedule.js';
import { exportFile } from '../core/transfer.js';
import { applyAppearance } from './appearance-preview.js';
import { actions, button, element, link, message, sectionHeader } from './dom.js';
import { featuredThemes, renderThemes, resolvedUIAppearance } from './themes-ui.js';
import { profilesList, renderProfiles, showProfileEditor } from './profiles-ui.js';
import { renderLayout, layoutPanel } from './layout-ui.js';
import { renderBackup, renderPrivacy } from './settings-ui.js';

const root = document.querySelector('#workspace');
const modal = document.querySelector('#modal');
const modalContent = document.querySelector('#modal-content');
const globalToggle = document.querySelector('#global-toggle');
const notification = document.querySelector('#notification');
const defaultKey = JSON.stringify(defaultAppearance);
const tab = Number(new URLSearchParams(location.search).get('tab'));
const tabId = Number.isInteger(tab) && tab > 0 ? tab : null;

let state;
let initial = true;
let timer;
let modalCleanup;
let editorCleanup;
let routeRevision = 0;
let currentPage = 'overview';
let context;
let appearanceCleanup;
let appearanceKey = '';
let saveDepth = 0;
let pastProfiles = [];
let futureProfiles = [];

function notify(text) {
  clearTimeout(timer);
  notification.textContent = text;
  notification.hidden = false;
  timer = setTimeout(() => { notification.hidden = true; }, 4200);
}

async function run(operation) {
  try {
    return await operation();
  } catch (error) {
    notify(message(error));
  }
}

function closeModal() {
  modalCleanup?.();
  modalCleanup = undefined;
  if (modal.open) modal.close();
}

function openModal(title, content, cleanup) {
  modalCleanup?.();
  modalCleanup = cleanup;
  const head = element('header', 'modal-head');
  const heading = element('h2', '', title);
  heading.id = 'modal-title';
  modal.setAttribute('aria-labelledby', heading.id);
  head.append(heading, button('Close dialog', closeModal, { symbol: 'close', only: true }));
  modalContent.replaceChildren(head, ...content);
  if (!modal.open) modal.showModal();
}

modal.addEventListener('close', () => {
  modalCleanup?.();
  modalCleanup = undefined;
});

function confirm(title, description, operation, actionLabel = 'Confirm') {
  const submit = button(actionLabel, () => run(async () => {
    submit.disabled = true;
    try {
      await operation();
      closeModal();
    } finally {
      submit.disabled = false;
    }
  }), { style: 'primary' });
  openModal(title, [element('p', 'muted', description), actions(button('Cancel', closeModal), submit)]);
}

function overview(target, ctx) {
  const hero = element('section', 'hero');
  hero.dataset.asSurface = 'banner';
  const content = element('div', 'hero-content');
  content.append(
    element('h1', '', 'Make the web your own.'),
    element('p', '', 'Give your favorite websites a new look with wallpapers, glass finishes, and colors you choose.'),
    actions(
      link('Browse themes', '#themes', { style: 'primary', symbol: 'palette' }),
      button('Add website', () => showProfileEditor(ctx), { symbol: 'add' }),
    ),
  );
  const art = element('div', 'hero-art');
  art.setAttribute('aria-hidden', 'true');
  const top = element('div', 'hero-art-top');
  top.append(element('i'), element('i'), element('i'));
  const body = element('div', 'hero-art-body');
  const windows = element('div');
  windows.append(element('i'), element('i'), element('i'));
  body.append(element('i'), windows);
  art.append(element('div', 'hero-art-back'), top, body);
  hero.append(content, art);
  target.append(hero);

  const currentLayout = ctx.state.layout.presets.find(item => item.id === ctx.state.layout.active);
  for (const key of currentLayout.order) {
    if (currentLayout.hidden.includes(key)) continue;
    const section = element('section');
    section.dataset.asSurface = key;
    layoutPanel(section, currentLayout.panels[key]);
    if (key === 'featured') {
      section.append(sectionHeader('Featured themes', 'Explore wallpapers, palettes, and materials.', link('View all themes', '#themes', { style: 'ghost', symbol: 'arrow_forward' })),
        featuredThemes(ctx));
    }
    if (key === 'sites') {
      section.append(sectionHeader('Your websites', undefined, link('Manage profiles', '#profiles', { style: 'ghost', symbol: 'arrow_forward' })),
        profilesList(ctx.state.profiles.slice(0, 4), ctx, true));
    }
    target.append(section);
  }
}

const routeTable = {
  overview: ['Overview', overview],
  profiles: ['Website profiles', renderProfiles],
  themes: ['Theme gallery', renderThemes],
  appearance: ['Appearance', async (target, ctx) => (await import('./appearance-editor.js')).mountAppearance(target, ctx)],
  layout: ['Layout', renderLayout],
  css: ['Custom CSS', async (target, ctx) => (await import('./css-editor.js')).mountCssEditor(target, ctx)],
  privacy: ['Privacy & permissions', renderPrivacy],
  backup: ['Import & export', renderBackup],
};

async function updateAppearance() {
  const appearance = resolvedUIAppearance(state, 'dashboard');
  const key = JSON.stringify(appearance);
  if (key === appearanceKey) return;
  appearanceKey = key;
  if (key === defaultKey) {
    appearanceCleanup?.();
    appearanceCleanup = undefined;
    return;
  }
  const cleanup = await applyAppearance(appearance, { target: 'dashboard' });
  if (appearanceKey !== key) cleanup();
  else appearanceCleanup = cleanup;
}

async function reset() {
  state = await resetState();
  pastProfiles = [];
  futureProfiles = [];
  updateFromState();
  closeModal();
  render();
  notify('Appearance Studio reset.');
}

function viewParams() {
  const [page, query] = location.hash.slice(1).split('?');
  return [Object.hasOwn(routeTable, page) ? page : 'overview', new URLSearchParams(query)];
}

function isEditor() {
  return currentPage === 'appearance' || currentPage === 'css';
}

async function save(patch, { remember = true } = {}) {
  saveDepth += 1;
  try {
    let previous;
    state = await saveState(current => {
      previous = current.profiles;
      return typeof patch === 'function' ? patch(current) : patch;
    });
    if (remember && JSON.stringify(previous) !== JSON.stringify(state.profiles)) {
      pastProfiles = [...pastProfiles.slice(-29), previous];
      futureProfiles = [];
    }
    updateFromState();
    if (!isEditor()) render({ keepScroll: true });
    return state;
  } finally {
    saveDepth -= 1;
  }
}

async function changeProfileHistory(direction) {
  const undoing = direction === 'undo';
  const source = undoing ? pastProfiles : futureProfiles;
  const destination = undoing ? futureProfiles : pastProfiles;
  const profiles = source.pop();
  if (!profiles) return;
  const previous = state.profiles;
  destination.push(previous);
  try {
    await save({ profiles }, { remember: false });
  } catch (error) {
    source.push(profiles);
    destination.pop();
    throw error;
  }
  notify(undoing ? 'Profile change undone.' : 'Profile change redone.');
}

async function render({ keepScroll = false } = {}) {
  const revision = ++routeRevision;
  editorCleanup?.();
  editorCleanup = undefined;
  const [page, params] = viewParams();
  const [title, show] = routeTable[page];
  currentPage = page;
  document.title = `${title} · Appearance Studio`;
  document.querySelector('#breadcrumb').textContent = title;
  for (const anchor of document.querySelectorAll('#main-nav a')) {
    if (anchor.hash === `#${page}`) anchor.setAttribute('aria-current', 'page');
    else anchor.removeAttribute('aria-current');
  }
  context = {
    state,
    tabId,
    profileId: params.get('profile'),
    presetId: params.get('preset'),
    target: params.get('target') ?? (params.has('profile') ? 'profile' : params.has('preset') ? 'preset' : 'dashboard'),
    canUndoProfiles: pastProfiles.length > 0,
    canRedoProfiles: futureProfiles.length > 0,
    changeProfileHistory,
    save, notify, run, closeModal, openModal, confirm, exportFile, reset,
  };
  if (!keepScroll) window.scrollTo(0, 0);
  // Keep slow module imports inside a private mount node until the route settles.
  const instance = element('div', 'view');
  root.replaceChildren(instance);
  try {
    const cleanup = await show(instance, context);
    if (revision !== routeRevision) {
      if (typeof cleanup === 'function') cleanup();
      return;
    }
    if (typeof cleanup === 'function') editorCleanup = cleanup;
  } catch (error) {
    if (revision === routeRevision) instance.append(element('p', 'muted', message(error)));
  }
  if (revision === routeRevision) root.removeAttribute('aria-busy');
}

const scheduler = observeSchedule(() => {
  if (state) run(updateAppearance);
}, () => state ? [state.ui.dashboardSchedule] : []);

function updateFromState() {
  globalToggle.checked = state.enabled;
  if (context) context.state = state;
  scheduler.update(() => [state.ui.dashboardSchedule]);
  run(updateAppearance);
}

window.addEventListener('hashchange', () => {
  closeModal();
  if (state) render();
});

globalToggle.addEventListener('change', () => run(async () => {
  await save({ enabled: globalToggle.checked });
  notify(state.enabled ? 'Website styling is on.' : 'Website styling is paused.');
}));

if (api?.storage) {
  run(async () => {
    state = await getState();
    updateFromState();
    await render();
    initial = false;
    subscribeState(next => {
      const changed = JSON.stringify(next) !== JSON.stringify(state);
      if (!saveDepth && JSON.stringify(next.profiles) !== JSON.stringify(state.profiles)) {
        pastProfiles = [];
        futureProfiles = [];
      }
      state = next;
      updateFromState();
      if (changed && !initial && !saveDepth && !isEditor() && !modal.open) render({ keepScroll: true });
    }, error => notify(message(error)));
  });
} else {
  root.replaceChildren(element('p', 'loading', 'Load Appearance Studio as a browser extension to use the dashboard.'));
  root.removeAttribute('aria-busy');
}
