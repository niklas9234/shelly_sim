import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Storage } from './runtime/storage.js';
import { Runtime } from './runtime/runtime.js';
import { benchmark } from './benchmark.js';

const initialHardware = { epoch: Date.UTC(2026, 11, 11, 17) / 1000, input: false, synced: true };
const sourceFile = new URL('../device/burner_logger.js', import.meta.url);

function boolean(value, name) {
  if (typeof value !== 'boolean') throw new TypeError(name + ' muss true oder false sein.');
  return value;
}

function integer(value, name, min, max = 253402300799) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(name + ' liegt außerhalb des gültigen Bereichs.');
  }
  return value;
}

function checkHardware(data) {
  return {
    input: boolean(data.input, 'input'),
    synced: boolean(data.synced, 'synced'),
    epoch: integer(data.epoch, 'epoch', 0)
  };
}

export class Simulator {
  constructor(directory) {
    mkdirSync(directory, { recursive: true });
    this.hardwareFile = join(directory, 'hardware.json');
    const hardware = existsSync(this.hardwareFile)
      ? checkHardware(JSON.parse(readFileSync(this.hardwareFile, 'utf8')))
      : initialHardware;
    this.storage = new Storage(join(directory, 'script-storage.json'));
    this.runtime = new Runtime({ ...hardware, storage: this.storage, scriptSource: readFileSync(sourceFile, 'utf8') });
    this.formats = benchmark();
  }

  saveHardware(changes = {}) {
    const { epoch, input, synced } = this.runtime;
    const temp = this.hardwareFile + '.tmp';
    const hardware = { epoch, input, synced, ...changes };
    writeFileSync(temp, JSON.stringify(hardware), { mode: 0o600 });
    renameSync(temp, this.hardwareFile);
  }

  control(action, params) {
    const rt = this.runtime;
    switch (action) {
      case 'input': {
        const input = boolean(params.state, 'state');
        // A power cut in an edge callback must preserve the physical level.
        this.saveHardware({ input });
        rt.setInput(input);
        break;
      }
      case 'advance': {
        const seconds = integer(params.seconds, 'seconds', 0, 253402300799 - rt.epoch);
        try {
          rt.advance(seconds);
        } finally {
          // A failing timer may have advanced only part of the requested time.
          this.saveHardware();
        }
        break;
      }
      case 'time': {
        const epoch = integer(params.epoch, 'epoch', 0);
        this.saveHardware({ epoch });
        rt.setTime(epoch);
        break;
      }
      case 'sync': {
        const synced = boolean(params.synced, 'synced');
        this.saveHardware({ synced });
        rt.setSynced(synced);
        break;
      }
      case 'restart': {
        const options = {};
        for (const key of ['input', 'synced']) {
          if (key in params) options[key] = boolean(params[key], key);
        }
        this.saveHardware(options);
        rt.restart(options);
        break;
      }
      case 'clear':
        this.storage.clear();
        rt.restart();
        break;
      case 'corrupt': {
        const key = params.key;
        if (!/^(meta[AB]|b[0-9])$/.test(key)) throw new TypeError('Unbekannter Storage-Key.');
        const value = this.storage.getItem(key);
        if (!value) throw new RangeError('Der gewählte Storage-Key enthält keine Daten.');
        this.storage.setItem(key, (value[0] === '!' ? '?' : '!') + value.slice(1));
        rt.restart();
        break;
      }
      case 'crash':
        rt.crashAfter(integer(params.after, 'after', 1));
        break;
      default:
        throw Object.assign(new Error('Unbekannte Simulatoraktion.'), { httpStatus: 404 });
    }
  }

  state() {
    const rt = this.runtime;
    const storage = [];
    for (let i = 0, size = this.storage.length; i < size; i++) {
      const key = this.storage.key(i);
      const value = this.storage.getItem(key);
      storage.push({ key, value, bytes: Buffer.byteLength(value) });
    }
    const status = rt.running ? rt.rpc('Script.GetBurnerStatus', {}) : null;
    const runs = [];
    if (rt.running) {
      let cursor = 0;
      for (;;) {
        const page = rt.rpc('Script.GetBurnerLog', { cursor, limit: 100 });
        runs.push(...page.runs);
        if (page.next_cursor == null) break;
        if (!(page.next_cursor > cursor)) throw new Error('RPC-Cursor ohne Fortschritt.');
        cursor = page.next_cursor;
      }
    }
    const capacity = { estimated_remaining: status?.estimated_remaining ?? null };
    return {
      input: rt.input, epoch: rt.epoch, synced: rt.synced, sys: rt.sys(), running: rt.running,
      status, storage, runs, capacity, benchmark: this.formats
    };
  }
}
