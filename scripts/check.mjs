import { readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

async function* scripts(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* scripts(path);
    else if (/\.(?:m?js)$/.test(path)) yield path;
  }
}
for (const directory of ['extension', 'scripts', 'tests']) {
  for await (const path of scripts(directory)) {
    const result = spawnSync(process.execPath, ['--check', path], { stdio: 'inherit' });
    if (result.status) process.exitCode = 1;
  }
}
