import { access, cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');
const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const manifest = {
  manifest_version: 3,
  name: 'Appearance Studio',
  version,
  description: 'Make websites and your browser toolbar feel like your own. All settings stay on this device.',
  permissions: ['storage', 'scripting', 'alarms', 'activeTab'],
  optional_host_permissions: ['http://*/*', 'https://*/*'],
  action: {
    default_title: 'Appearance Studio',
    default_popup: 'ui/popup.html',
    default_icon: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png', 48: 'icons/icon-48.png' },
  },
  icons: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png', 48: 'icons/icon-48.png', 128: 'icons/icon-128.png' },
  options_ui: { page: 'ui/dashboard.html', open_in_tab: true },
  content_security_policy: {
    extension_pages: "default-src 'self'; script-src 'self'; object-src 'none'; img-src 'self' data: blob:; font-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none';",
  },
};

await Promise.all([
  'background.js', 'core/appearance.js', 'core/css-security.js', 'site/bridge.js', 'ui/dashboard.html',
  'ui/dashboard.js', 'ui/popup.html', 'ui/popup.js', 'ui/appearance-editor.js', 'ui/css-editor.js',
  'ui/css-sample.html', 'icons/icon-16.png', 'icons/icon-32.png', 'icons/icon-48.png', 'icons/icon-128.png',
].map(path => access(join(root, 'extension', path))));
await mkdir(dist, { recursive: true });
for (const browser of ['chromium', 'firefox']) {
  const destination = join(dist, browser);
  await rm(destination, { recursive: true, force: true });
  await cp(join(root, 'extension'), destination, { recursive: true });
  const target = structuredClone(manifest);
  if (browser === 'chromium') {
    target.minimum_chrome_version = '120';
    target.background = { service_worker: 'background.js', type: 'module' };
  } else {
    target.background = { scripts: ['background.js'], type: 'module' };
    target.browser_specific_settings = {
      gecko: {
        id: 'appearance-studio@local-studio.invalid',
        strict_min_version: '128.0',
        data_collection_permissions: { required: ['none'] },
      },
    };
  }
  await writeFile(join(destination, 'manifest.json'), JSON.stringify(target, null, 2) + '\n');
  for (const name of ['LICENSE', 'NOTICE.md', 'PRIVACY.md', 'README.md', 'SECURITY.md', 'PROGRESS.md']) {
    await cp(join(root, name), join(destination, name));
  }
  const archive = join(dist, `appearance-studio-${browser}.zip`);
  await rm(archive, { force: true });
  const result = spawnSync('zip', ['-q', '-r', archive, ...await readdir(destination)], { cwd: destination, stdio: 'inherit' });
  if (result.error || result.status !== 0) throw result.error ?? new Error(`zip failed for ${browser}`);
  console.log(`Built dist/appearance-studio-${browser}.zip`);
}
