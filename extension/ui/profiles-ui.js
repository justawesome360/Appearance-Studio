import { storeImage, readAssetURL } from '../core/assets.js';
import { createProfile, normalizeProfile } from '../site/profiles.js';
import { hasProfileAccess, requestProfileAccess } from '../site/permissions.js';
import { actions, button, checkedLabel, element, emptyState, header, icon, input, label, link, panel, searchBox, select } from './dom.js';

const matchTypes = [
  ['domain', 'Exact domain'],
  ['subdomains', 'Domain and subdomains'],
  ['url-prefix', 'Starts with URL'],
  ['url', 'Exact URL'],
  ['global', 'All websites'],
];
const exclusionTypes = matchTypes.filter(([id]) => id !== 'global');

function patternLabel(kind) {
  if (kind === 'global') return 'All websites';
  return matchTypes.find(([key]) => key === kind)?.[1] ?? 'Website';
}

function setPatternInput(node, kind) {
  node.placeholder = kind === 'domain' || kind === 'subdomains' ? 'example.com' : 'https://example.com/path';
  node.required = kind !== 'global';
  node.disabled = kind === 'global';
}

export function siteMark(profile) {
  const mark = element('span', 'site-mark');
  mark.setAttribute('aria-hidden', 'true');
  if (profile.icon.startsWith('img-')) {
    mark.append(icon('language'));
    readAssetURL(profile.icon).then(url => {
      if (!url?.startsWith('data:image/')) return;
      const img = element('img');
      img.alt = '';
      img.src = url;
      mark.replaceChildren(img);
    }).catch(() => {});
  } else if (profile.icon) {
    mark.textContent = profile.icon;
  } else {
    mark.append(icon('language'));
  }
  return mark;
}

export function updateProfile(state, next) {
  return state.profiles.some(profile => profile.id === next.id)
    ? state.profiles.map(profile => profile.id === next.id ? next : profile)
    : [...state.profiles, next];
}

function addExclusion(list, rule = {}) {
  const item = element('div', 'exclusion-row row');
  const match = select(exclusionTypes, rule.kind ?? 'domain');
  match.setAttribute('aria-label', 'Exclusion match type');
  const pattern = input('text', rule.pattern ?? '', 8192);
  pattern.setAttribute('aria-label', 'Exclusion pattern');
  match.addEventListener('change', () => setPatternInput(pattern, match.value));
  setPatternInput(pattern, match.value);
  const remove = button('Remove exclusion', () => item.remove(), { symbol: 'delete', only: true });
  item.append(match, pattern, remove);
  list.append(item);
}

export function showProfileEditor(ctx, existing, suggested = {}) {
  const profile = existing ?? createProfile({ ...suggested, enabled: false, appearanceEnabled: false });
  const name = input('text', existing?.name ?? suggested.name ?? '', 80);
  name.placeholder = 'Profile name';
  name.required = true;
  const kind = select(matchTypes, profile.kind);
  const pattern = input('text', profile.pattern, 8192);
  const patternRow = label('Domain or URL', pattern);
  const kindNotice = element('p', 'help');
  function changeMatch() {
    setPatternInput(pattern, kind.value);
    patternRow.hidden = kind.value === 'global';
    kindNotice.hidden = kind.value !== 'global';
    kindNotice.textContent = 'Enabling this profile can ask your browser to grant access to all HTTP and HTTPS websites. You can revoke that permission any time.';
  }
  changeMatch();
  kind.addEventListener('change', changeMatch);
  const customIcon = input('text', profile.icon.startsWith('img-') ? '' : profile.icon, 14);
  customIcon.placeholder = 'e.g. 🌿';
  const fileIcon = input('file');
  fileIcon.accept = 'image/png,image/jpeg,image/webp';
  const exclusions = element('div', 'stack');
  for (const rule of profile.exclusions) addExclusion(exclusions, rule);
  const more = element('details', 'form-group');
  more.append(element('summary', '', 'Icon and exclusions'));
  more.append(element('div', 'field-grid'));
  more.lastChild.append(label('Emoji or symbol', customIcon), label('Upload icon', fileIcon));
  more.append(
    element('p', 'help', 'Exclude specific websites or pages from this profile.'),
    exclusions,
    button('Add exclusion', () => {
      if (exclusions.children.length < 60) addExclusion(exclusions);
    }, { symbol: 'add' }),
  );
  const layout = checkedLabel('Apply optional website typography and spacing', profile.websiteLayout);
  const error = element('p', 'profile-error');
  error.setAttribute('role', 'alert');
  const form = element('form', 'form-group');
  const fields = element('div', 'field-grid');
  fields.append(label('Match', kind), patternRow);
  const submit = button(existing ? 'Save profile' : 'Create profile', () => {}, { style: 'primary', symbol: 'check' });
  submit.type = 'submit';
  form.append(label('Profile name', name), fields, kindNotice, layout, more, error, actions(submit));
  form.addEventListener('submit', event => {
    event.preventDefault();
    error.textContent = '';
    const rules = [...exclusions.children].map(row => {
      const [type, value] = row.children;
      return { kind: type.value, pattern: value.value };
    });
    const next = normalizeProfile({
      ...profile,
      name: name.value, kind: kind.value, pattern: pattern.value,
      exclusions: rules, websiteLayout: layout.querySelector('input').checked,
    });
    if (next.kind !== 'global' && !next.pattern) {
      error.textContent = 'Enter a valid domain or complete HTTP or HTTPS URL.';
      return;
    }
    if (next.exclusions.length !== rules.length) {
      error.textContent = 'Check the domain or URL in each exclusion.';
      return;
    }
    if (profile.kind !== next.kind || profile.pattern !== next.pattern) next.enabled = false;
    ctx.run(async () => {
      submit.disabled = true;
      try {
        next.icon = fileIcon.files[0] ? await storeImage(fileIcon.files[0])
          : customIcon.value.trim() || (profile.icon.startsWith('img-') ? profile.icon : '');
        await ctx.save(state => ({ profiles: updateProfile(state, next) }));
        ctx.closeModal();
        ctx.notify(existing ? 'Profile saved.' : 'Profile created. Enable it to grant website access.');
      } finally {
        submit.disabled = false;
      }
    });
  });
  ctx.openModal(existing ? 'Edit website profile' : 'New website profile', [form]);
}

async function enableProfile(profile, ctx) {
  if (!await requestProfileAccess(profile)) {
    ctx.notify('Website access was declined. The profile is paused.');
    return;
  }
  await ctx.save(state => ({ profiles: state.profiles.map(item => item.id === profile.id ? { ...item, enabled: true } : item) }));
  ctx.notify('Website profile enabled.');
}

function enableControl(profile, ctx) {
  const node = button('Enable', () => {
    if (profile.kind === 'global') {
      ctx.confirm('Allow styling on all websites?',
        'The browser will ask for access to all HTTP and HTTPS websites. This profile can then apply custom styles to any of them. You can exclude specific websites and revoke the permission at any time.',
        () => enableProfile(profile, ctx), 'Continue to permission request');
      return;
    }
    ctx.run(() => enableProfile(profile, ctx));
  }, { style: 'primary' });
  return node;
}

function profileOptions(profile, ctx, index) {
  const exportProfile = button('Export profile', () => ctx.run(() => ctx.exportFile('profile', profile)), { symbol: 'download' });
  const duplicate = button('Duplicate', () => ctx.run(async () => {
    const copy = createProfile({ ...profile, id: undefined, name: `${profile.name} copy`, enabled: false });
    await ctx.save(state => ({ profiles: [...state.profiles, copy] }));
    ctx.closeModal();
    ctx.notify('Profile duplicated.');
  }));
  const remove = button('Delete', () => ctx.confirm('Delete this website profile?', 'Its appearance and CSS will be removed from matching pages.', async () => {
    await ctx.save(state => ({ profiles: state.profiles.filter(item => item.id !== profile.id) }));
    ctx.notify('Profile deleted.');
  }), { style: 'danger' });
  const reorder = (delta, description, symbol) => {
    const node = button(description, () => ctx.run(async () => {
      await ctx.save(state => {
        const profiles = state.profiles.slice();
        const from = profiles.findIndex(item => item.id === profile.id);
        if (from === -1 || !profiles[from + delta]) return {};
        [profiles[from + delta], profiles[from]] = [profiles[from], profiles[from + delta]];
        return { profiles };
      });
      ctx.closeModal();
      ctx.notify('Profile order updated.');
    }), { symbol });
    node.disabled = !ctx.state.profiles[index + delta];
    return node;
  };
  const moveEarlier = reorder(-1, 'Move earlier', 'chevron_left');
  const moveLater = reorder(1, 'Move later', 'chevron_right');
  ctx.openModal(profile.name, [
    element('p', 'muted', 'Where matches have the same specificity, profiles later in the list take precedence.'),
    actions(exportProfile, duplicate, moveEarlier, moveLater, remove),
  ]);
}

export function profilesList(profiles, ctx, compact = false) {
  const list = element('div', 'profile-list');
  if (!profiles.length) {
    list.append(emptyState('No website profiles yet', 'Create a profile to choose where your themes and CSS apply.',
      button('Add website', () => showProfileEditor(ctx), { symbol: 'add' })));
    return list;
  }
  for (const profile of profiles) {
    const index = ctx.state.profiles.findIndex(item => item.id === profile.id);
    const node = panel('site-row');
    const name = element('div');
    const description = profile.pattern
      ? `${profile.pattern} · ${patternLabel(profile.kind)}`
      : patternLabel(profile.kind);
    name.append(element('h3', '', profile.name), element('p', 'muted', description));
    const main = element('div', 'site-details');
    main.append(siteMark(profile), name);
    const configure = link('Appearance', `#appearance?profile=${encodeURIComponent(profile.id)}`, { symbol: 'palette' });
    const active = element('span', `pill${profile.enabled ? '' : ' paused'}`, profile.enabled ? 'Enabled' : 'Paused');
    const toggle = profile.enabled
      ? button('Pause', () => ctx.run(async () => {
        await ctx.save(state => ({ profiles: state.profiles.map(item => item.id === profile.id ? { ...item, enabled: false } : item) }));
        ctx.notify('Profile paused.');
      }))
      : enableControl(profile, ctx);
    if (profile.enabled) {
      hasProfileAccess(profile).then(hasAccess => {
        if (hasAccess) return;
        active.textContent = 'Needs access';
        active.classList.add('paused');
        toggle.replaceWith(enableControl(profile, ctx));
      }).catch(() => {});
    }
    const controls = [active, configure];
    if (!compact) controls.push(
      link('CSS', `#css?profile=${encodeURIComponent(profile.id)}`, { symbol: 'code' }), toggle,
      button('Edit matching', () => showProfileEditor(ctx, profile), { symbol: 'edit', only: true }),
      button('More profile actions', () => profileOptions(profile, ctx, index), { symbol: 'more_horiz', only: true }),
    );
    node.append(main, actions(...controls));
    list.append(node);
  }
  return list;
}

export function renderProfiles(root, ctx) {
  const create = button('New profile', () => showProfileEditor(ctx), { style: 'primary', symbol: 'add', id: 'new-profile' });
  const undo = button('Undo', () => ctx.run(() => ctx.changeProfileHistory('undo')));
  const redo = button('Redo', () => ctx.run(() => ctx.changeProfileHistory('redo')));
  undo.disabled = !ctx.canUndoProfiles;
  redo.disabled = !ctx.canRedoProfiles;
  root.append(header('Website profiles', 'Choose where to apply themes, element changes, and custom CSS.', actions(undo, redo, create)));
  const contents = element('div', 'stack');
  const search = searchBox('Search profiles', 'profile-search', query => {
    const results = ctx.state.profiles.filter(profile => `${profile.name} ${profile.pattern}`.toLowerCase().includes(query));
    contents.replaceChildren(query && !results.length
      ? emptyState('No profiles found', 'Try another domain or profile name.')
      : profilesList(results, ctx));
  });
  if (ctx.state.profiles.length) root.append(actions(search));
  root.append(contents);
  contents.append(profilesList(ctx.state.profiles, ctx));
}
