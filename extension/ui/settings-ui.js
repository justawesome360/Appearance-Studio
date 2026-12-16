import { createPreset, pruneUnusedAssets } from '../core/state.js';
import { prepareImport } from '../core/transfer.js';
import { createProfile } from '../site/profiles.js';
import { grantedOrigins, revokeOrigin } from '../site/permissions.js';
import { actions, button, element, emptyState, header, label, panel, sectionHeader } from './dom.js';

export function renderPrivacy(root, ctx) {
  root.append(header('Privacy & permissions', 'Appearance settings, files, and styles live in this browser profile.'));
  const permissions = panel('stack');
  permissions.append(sectionHeader('Website permissions', 'The browser only grants website access after you approve a request.'));
  const grants = element('div', 'block-list');
  permissions.append(grants);
  async function loadPermissions() {
    const origins = await grantedOrigins();
    grants.replaceChildren();
    if (!origins.length) {
      grants.append(emptyState('No website permissions', 'Permissions will appear here after you enable a website profile.'));
      return;
    }
    for (const origin of origins) {
      const row = panel('site-row permission');
      const revoke = button('Revoke', () => ctx.run(async () => {
        if (!await revokeOrigin(origin)) {
          ctx.notify('The browser did not remove this permission.');
          return;
        }
        await loadPermissions();
        ctx.notify('Website permission revoked.');
      }), { style: 'danger' });
      row.append(element('strong', '', origin), revoke);
      grants.append(row);
    }
  }
  ctx.run(loadPermissions);
  const boundary = panel('stack');
  boundary.append(
    element('h2', '', 'How website styling works'),
    element('p', 'muted', 'Appearance Studio reads the current address to match profiles. It applies CSS and displays the local assets you choose. The element picker generates a selector from the element you click. Appearance Studio does not save page content, browser history, or credentials.'),
    element('p', 'muted', 'Browsers restrict extensions on internal pages, extension pages, and some stores and privileged sites. Some websites can block images or fonts with their own Content Security Policy. Page editors, browser extensions, and updates to site structure can change how overrides look.'),
    element('p', 'muted', 'Custom CSS runs only after validation. Imports, URL-based resources, and some advanced CSS syntax are blocked. Export files include the settings and any local assets they reference.'),
  );
  root.append(permissions, boundary);
}

export function renderBackup(root, ctx) {
  root.append(header('Import & export', 'Move themes, profiles, layouts, or a complete backup between browser profiles.'));
  const transfer = panel('stack');
  const download = button('Export backup', () => ctx.run(() => ctx.exportFile('backup', ctx.state)), { style: 'primary', symbol: 'download' });
  const file = element('input');
  file.type = 'file';
  file.accept = 'application/json,.json';
  file.id = 'import-file';
  file.addEventListener('change', () => ctx.run(async () => {
    const selected = file.files[0];
    if (!selected) return;
    file.value = '';
    const { kind, restore } = await prepareImport(selected);
    if (kind === 'backup') {
      ctx.confirm('Restore this backup?', 'This replaces your saved settings and profiles. Restored website profiles are paused until you enable them.',
        async () => {
          const { payload } = await restore();
          await ctx.save(payload);
          ctx.notify('Backup restored.');
        }, 'Restore backup');
      return;
    }
    const { payload } = await restore();
    await ctx.save(state => {
      if (kind === 'theme') return { themes: [...state.themes, createPreset(payload.name, payload.appearance)] };
      if (kind === 'profile') return { profiles: [...state.profiles, createProfile({ ...payload, id: undefined, enabled: false })] };
      return { layout: { presets: [...state.layout.presets, { ...payload, id: `layout-${crypto.randomUUID()}` }] } };
    });
    ctx.notify(`${kind.charAt(0).toUpperCase()}${kind.slice(1)} imported.`);
  }));
  transfer.append(sectionHeader('Local backup'), element('p', 'muted', 'Backup files include local images and fonts used in saved settings. Website permissions are managed separately by your browser.'),
    actions(download), label('Import an Appearance Studio file', file));

  const maintenance = panel('stack');
  const prune = button('Remove unused assets', () => ctx.run(async () => {
    await pruneUnusedAssets();
    ctx.notify('Unused assets removed.');
  }));
  const reset = button('Reset Appearance Studio', () => ctx.confirm('Reset Appearance Studio?',
    'This deletes profiles, themes, layouts, custom CSS and local files, and revokes all website permissions.',
    ctx.reset, 'Reset all settings'), { id: 'reset-studio', style: 'danger', symbol: 'delete' });
  maintenance.append(sectionHeader('Storage'), element('p', 'muted', 'Remove assets no longer referenced by your saved settings, or reset the entire extension.'), actions(prune, reset));
  root.append(transfer, maintenance);
}
