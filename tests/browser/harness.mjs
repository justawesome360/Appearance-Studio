import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

export async function waitFor(label, predicate, timeout = 8000) {
  const deadline = Date.now() + timeout;
  let lastError;
  do {
    try {
      const value = await predicate();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await delay(100);
  } while (Date.now() < deadline);
  throw new Error(`Timed out waiting for ${label}`, { cause: lastError });
}

export function launchProcess(binary, args, overrides = {}, descriptors = []) {
  const stdio = ['ignore', 'pipe', 'pipe', ...descriptors];
  const child = spawn(binary, args, { detached: true, stdio, env: { ...process.env, ...overrides } });
  let log = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8').on('data', (chunk) => {
      log = (log + chunk).slice(-12000);
    });
  }
  child.on('error', (error) => {
    log = (log + error.message).slice(-12000);
  });
  return {
    stdio: child.stdio,
    get log() { return log; },
    async stop() {
      if (!child.pid) return;
      const signalGroup = (signal) => {
        try {
          process.kill(-child.pid, signal);
        } catch (error) {
          if (error.code !== 'ESRCH') throw error;
        }
      };
      signalGroup('SIGTERM');
      try {
        await waitFor(binary + ' to exit', () => child.exitCode !== null || child.signalCode !== null, 3000);
      } catch {
        signalGroup('SIGKILL');
      }
    },
  };
}
