import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Runtime } from '../src/runtime/runtime.js';
import { Storage } from '../src/runtime/storage.js';

const source = readFileSync(new URL('../device/burner_logger.js', import.meta.url), 'utf8');
export const epoch = 1_800_000_000;

// Legacy system-clock tests explicitly enable the optional clock source.
export function device(t, offline = false) {
  const scriptSource = offline ? source : source.replace('let useSystemClock = false;', 'let useSystemClock = true;');
  const dir = mkdtempSync(join(tmpdir(), 'shelly-logger-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'storage.json');
  const storage = new Storage(file);
  const runtime = new Runtime({ storage, scriptSource, epoch, input: false });
  return { runtime, storage };
}

export function cycle(runtime, seconds = 1) {
  runtime.setInput(true);
  runtime.advance(seconds);
  runtime.setInput(false);
}

export function status(runtime) {
  return runtime.rpc('Script.GetBurnerStatus', {});
}

export function log(runtime, params = {}) {
  return runtime.rpc('Script.GetBurnerLog', params);
}
