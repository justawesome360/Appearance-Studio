import { access, cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');
const source = join(root, 'extension');
const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const manifest = JSON.parse(await readFile(join(source, 'manifest.json'), 'utf8'));
if (manifest.version !== version) {
  throw new Error('The versions in extension/manifest.json and package.json must match.');
}

await Promise.all([
  'background.js', 'core/appearance.js', 'core/css-security.js', 'core/text-highlight.js',
  'site/discovery.js', 'site/bridge.js', 'ui/dashboard.html',
  'ui/dashboard.js', 'ui/popup.html', 'ui/popup.js', 'ui/appearance-editor.js', 'ui/css-editor.js',
  'ui/css-sample.html', 'icons/icon-16.png', 'icons/icon-32.png', 'icons/icon-48.png', 'icons/icon-128.png',
].map(path => access(join(source, path))));
await mkdir(dist, { recursive: true });
for (const browser of ['chromium', 'firefox']) {
  const destination = join(dist, browser);
  await rm(destination, { recursive: true, force: true });
  await cp(source, destination, { recursive: true });
  if (browser === 'firefox') {
    const target = structuredClone(manifest);
    delete target.minimum_chrome_version;
    target.background = { scripts: [manifest.background.service_worker], type: 'module' };
    target.browser_specific_settings = {
      gecko: {
        id: 'appearance-studio@local-studio.invalid',
        strict_min_version: '128.0',
        data_collection_permissions: { required: ['none'] },
      },
    };
    await writeFile(join(destination, 'manifest.json'), JSON.stringify(target, null, 2) + '\n');
  }
  for (const name of ['LICENSE', 'NOTICE.md', 'PRIVACY.md', 'README.md', 'SECURITY.md', 'PROGRESS.md']) {
    await cp(join(root, name), join(destination, name));
  }
  const archive = join(dist, `appearance-studio-${browser}.zip`);
  await rm(archive, { force: true });
  const result = spawnSync('zip', ['-q', '-r', archive, ...await readdir(destination)], { cwd: destination, stdio: 'inherit' });
  if (result.error || result.status !== 0) throw result.error ?? new Error(`zip failed for ${browser}`);
  console.log(`Built dist/appearance-studio-${browser}.zip`);
}
