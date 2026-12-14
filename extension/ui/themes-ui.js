import { defaultAppearance } from '../core/appearance.js';
import { createPreset } from '../core/state.js';
import { api } from '../core/browser.js';
import { bundledThemes, findBundledTheme, themeGroups } from '../core/themes.js';
import { readAssetURL } from '../core/assets.js';
import { resolveAppearance } from '../core/schedule.js';
import { createProfile, normalizeRule, permissionOrigins, websiteURL } from '../site/profiles.js';
import { actions, button, checkedLabel, element, emptyState, header, icon, input, label, link, message, searchBox, select } from './dom.js';
import { createAppearancePreview } from './appearance-preview.js';

const featuredIds = ['bundled-frutiger-aero', 'bundled-prism-studio', 'bundled-paper-garden', 'bundled-dark-aero'];
const groups = new Map(themeGroups.map(group => [group.id, group.name]));
const imageRoot = new URL('../assets/themes/', import.meta.url);

function picture(theme) {
  const colors = theme.appearance.colors;
  const node = element('div', 'theme-picture');
  node.setAttribute('aria-hidden', 'true');
  node.style.setProperty('--theme-background', colors.background);
  node.style.setProperty('--theme-panel', colors.panel);
  node.style.setProperty('--theme-accent', colors.accent);
  node.style.setProperty('--theme-border', colors.border);
  const wallpaper = theme.wallpaper ?? theme.appearance.background.wallpaper;
  if (/^[a-z0-9-]+$/.test(wallpaper ?? '')) {
    node.style.setProperty('--theme-wallpaper', `url("${new URL(`${wallpaper}.webp`, imageRoot)}")`);
  } else {
    const asset = theme.appearance.background.image ?? theme.appearance.background.slides[0];
    if (asset) {
      readAssetURL(asset).then(url => {
        if (url?.startsWith('data:image/')) node.style.setProperty('--theme-wallpaper', `url("${url}")`);
      }).catch(() => {});
    }
  }
  const preview = element('span', 'theme-window');
  const bar = element('i');
  const body = element('span');
  bar.append(element('b'), element('b'), element('b'));
  body.append(element('b'), element('b'));
  preview.append(bar, body);
  node.append(preview);
  return node;
}

function themeCard(theme, ctx) {
  const node = button(theme.name, () => showTheme(theme, ctx));
  node.className = 'card theme-card';
  node.dataset.themeId = theme.id;
  node.setAttribute('aria-label', `Preview ${theme.name}`);
  const meta = element('div', 'theme-meta');
  const copy = element('div');
  copy.append(element('strong', '', theme.name), element('small', '', groups.get(theme.category) ?? 'My presets'));
  meta.append(copy, icon('arrow_forward'));
  node.replaceChildren(picture(theme), meta);
  return node;
}

export function featuredThemes(ctx) {
  const grid = element('div', 'theme-grid');
  grid.append(...featuredIds.map(findBundledTheme).filter(Boolean).map(theme => themeCard(theme, ctx)));
  return grid;
}

function themeDestination(state) {
  return [
    ['dashboard', 'Dashboard'],
    ['popup', 'Toolbar popup'],
    ['studio', 'Dashboard and popup'],
    ...state.profiles.map(profile => [`profile:${profile.id}`, profile.name]),
  ];
}

const manual = schedule => ({ ...schedule, mode: 'manual', manual: null, override: null });

async function setTheme(theme, destination, ctx, additionalSite = '') {
  await ctx.save(state => {
    const appearance = structuredClone(theme.appearance);
    const patch = {};
    const studio = ['dashboard', 'popup', 'studio'].includes(destination);
    if (studio) {
      patch.ui = {};
      if (destination !== 'popup') {
        patch.ui.dashboard = appearance;
        patch.ui.dashboardSchedule = manual(state.ui.dashboardSchedule);
      }
      if (destination !== 'dashboard') {
        patch.ui.popup = appearance;
        patch.ui.popupSchedule = manual(state.ui.popupSchedule);
      }
      if (destination === 'popup') patch.ui.syncPopup = false;
    }
    const site = studio ? additionalSite : destination.startsWith('profile:') ? destination.slice('profile:'.length) : '';
    if (site) {
      patch.profiles = state.profiles.map(profile => profile.id === site
        ? { ...profile, appearance, appearanceEnabled: theme.id !== undefined, schedule: manual(profile.schedule) }
        : profile);
    }
    return patch;
  });
}

async function applyToWebsites(theme, ctx, selected, all = false) {
  if (!selected.length) throw new Error('Select a website or enter a domain.');
  const origins = [...new Set(selected.flatMap(permissionOrigins))];
  if (!await api.permissions.request({ origins })) {
    throw new Error('Website access was declined. The theme was not applied.');
  }
  await ctx.save(state => {
    const appearance = structuredClone(theme.appearance);
    const added = [];
    const ids = new Set(selected.map(profile => {
      const existing = state.profiles.find(current => current.id === profile.id)
        ?? state.profiles.find(current => current.kind === profile.kind && current.pattern === profile.pattern);
      if (!existing && !added.some(current => current.id === profile.id)) added.push(profile);
      return existing?.id ?? profile.id;
    }));
    if (state.profiles.length + added.length > 200) throw new Error('The website profile limit is 200.');
    const profiles = [...state.profiles, ...added].map(profile => {
      return ids.has(profile.id) || (all && profile.enabled && profile.appearanceEnabled)
        ? { ...profile, appearance, enabled: true, appearanceEnabled: true, schedule: manual(profile.schedule) }
        : profile;
    });
    return { profiles };
  });
  ctx.closeModal();
  ctx.notify(`${theme.name} applied.`);
}

function selectWebsites(theme, ctx) {
  const list = element('div', 'stack');
  const selectedIds = new Set();
  const profiles = ctx.state.profiles.filter(profile => profile.kind !== 'global' && profile.pattern);
  for (const profile of profiles) {
    list.append(checkedLabel(`${profile.name} · ${profile.pattern}`, false, checked => {
      if (checked) selectedIds.add(profile.id);
      else selectedIds.delete(profile.id);
    }));
  }
  const domain = input('text', '', 253);
  domain.placeholder = 'example.com';
  const apply = button('Apply to selected websites', () => ctx.run(async () => {
    const selected = profiles.filter(profile => selectedIds.has(profile.id));
    const typed = domain.value.trim();
    if (typed) {
      const { pattern } = normalizeRule({ kind: 'domain', pattern: websiteURL(typed)?.hostname ?? typed });
      if (!pattern) throw new Error('Enter a valid website domain.');
      const existing = ctx.state.profiles.find(profile => profile.kind === 'domain' && profile.pattern === pattern);
      selected.push(existing ?? createProfile({ name: pattern, kind: 'domain', pattern }));
    }
    await applyToWebsites(theme, ctx, selected);
  }), { style: 'primary' });
  ctx.openModal('Select websites', [list, label('Add a website domain', domain), actions(apply)]);
}

function editPreset(theme, ctx) {
  const name = input('text', theme.name, 100);
  const ok = button('Save name', async () => {
    if (!name.value.trim()) {
      name.focus();
      return;
    }
    await ctx.run(async () => {
      await ctx.save(state => ({ themes: state.themes.map(item => item.id === theme.id ? { ...item, name: name.value.trim() } : item) }));
      ctx.closeModal();
      ctx.notify('Preset renamed.');
    });
  }, { style: 'primary' });
  ctx.openModal('Rename preset', [label('Name', name), actions(ok)]);
}

function showTheme(theme, ctx) {
  const isBundled = !!findBundledTheme(theme.id);
  const preview = createAppearancePreview();
  const destination = select(themeDestination(ctx.state), 'dashboard');
  const anotherSite = select([['', 'None'], ...ctx.state.profiles.map(profile => [profile.id, profile.name])], '');
  const combined = label('Also apply to this website profile', anotherSite);
  combined.hidden = !ctx.state.profiles.length;
  destination.addEventListener('change', () => {
    combined.hidden = !ctx.state.profiles.length || !['dashboard', 'popup', 'studio'].includes(destination.value);
  });
  const apply = button('Apply theme', () => ctx.run(async () => {
    await setTheme(theme, destination.value, ctx, anotherSite.value);
    ctx.closeModal();
    ctx.notify(`${theme.name} applied.`);
  }), { style: 'primary', symbol: 'check' });
  const all = button('Apply to all websites', () => ctx.run(() => {
    const profile = ctx.state.profiles.findLast(item => item.kind === 'global')
      ?? createProfile({ name: 'All websites', kind: 'global' });
    return applyToWebsites(theme, ctx, [profile], true);
  }));
  const duplicate = button(isBundled ? 'Save as preset' : 'Duplicate', () => ctx.run(async () => {
    const preset = createPreset(isBundled ? theme.name : `${theme.name} copy`, theme.appearance);
    await ctx.save(state => ({ themes: [...state.themes, preset] }));
    ctx.closeModal();
    ctx.notify('Saved to My presets.');
  }));
  const download = button('Export', () => ctx.run(() => ctx.exportFile('theme', theme)), { symbol: 'download' });
  const controls = [apply, duplicate, download];
  if (!isBundled) {
    controls.push(link('Edit appearance', `#appearance?preset=${encodeURIComponent(theme.id)}`, { symbol: 'edit' }));
    controls.push(button('Rename', () => editPreset(theme, ctx)));
    controls.push(button('Delete', () => ctx.confirm('Delete this preset?', 'Existing appearances keep their saved settings.', async () => {
      await ctx.save(state => ({ themes: state.themes.filter(item => item.id !== theme.id) }));
      ctx.notify('Preset deleted.');
    }), { style: 'danger' }));
  }
  ctx.openModal(theme.name, [
    preview.root, preview.actions, label('Apply to', destination), combined, actions(...controls),
    actions(button('Select websites…', () => selectWebsites(theme, ctx)), all),
  ], preview.destroy);
  preview.update(theme.appearance).catch(error => ctx.notify(message(error)));
}

export function renderThemes(root, ctx) {
  const make = button('New preset', () => {
    const name = input('text', '', 100);
    const save = button('Create preset', () => ctx.run(async () => {
      if (!name.value.trim()) {
        name.focus();
        return;
      }
      const preset = createPreset(name.value.trim(), defaultAppearance);
      await ctx.save(state => ({ themes: [...state.themes, preset] }));
      ctx.closeModal();
      location.hash = `appearance?preset=${encodeURIComponent(preset.id)}`;
    }), { style: 'primary' });
    ctx.openModal('New appearance preset', [label('Preset name', name), actions(save)]);
  }, { style: 'primary', symbol: 'add' });
  const reset = button('Reset appearance', () => {
    const choose = select(themeDestination(ctx.state), 'dashboard');
    const restore = button('Restore original', () => ctx.run(async () => {
      await setTheme({ appearance: defaultAppearance }, choose.value, ctx);
      ctx.closeModal();
      ctx.notify('Original appearance restored.');
    }), { style: 'primary' });
    ctx.openModal('Restore original appearance', [label('Reset', choose), actions(restore)]);
  });
  root.append(header('Theme gallery', `Preview ${bundledThemes.length} bundled themes or build a collection of your own.`, actions(reset, make)));
  const result = element('div', 'theme-grid gallery-grid');
  let category = 'all';
  let query = '';
  const filters = element('div', 'filters');
  const all = [['all', 'All themes'], ...groups, ['saved', 'My presets']];
  function populate() {
    const allThemes = [...bundledThemes, ...ctx.state.themes];
    const visible = allThemes.filter(theme => {
      const group = theme.category ?? 'saved';
      return (category === 'all' || group === category)
        && `${theme.name} ${groups.get(group) ?? 'My presets'}`.toLowerCase().includes(query);
    });
    result.replaceChildren(...visible.map(theme => themeCard(theme, ctx)));
    if (!visible.length) result.append(emptyState('No themes found', 'Try another search or create a preset.'));
  }
  for (const [groupId, title] of all) {
    const control = button(title, () => {
      category = groupId;
      for (const child of filters.querySelectorAll('[aria-pressed]')) child.setAttribute('aria-pressed', String(child === control));
      populate();
    }, { style: 'filter' });
    control.setAttribute('aria-pressed', String(category === groupId));
    filters.append(control);
  }
  filters.append(searchBox('Search themes', 'theme-search', value => {
    query = value;
    populate();
  }));
  root.append(filters, result);
  populate();
}

export function resolvedUIAppearance(state, target) {
  const key = target === 'popup' && !state.ui.syncPopup ? 'popup' : 'dashboard';
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  return resolveAppearance(state.ui[key], state.ui[`${key}Schedule`], [...bundledThemes, ...state.themes], dark);
}
