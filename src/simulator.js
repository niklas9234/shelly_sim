import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { format } from 'node:util';
import { Storage } from './runtime/storage.js';
import { Runtime } from './runtime/runtime.js';
import { benchmark } from './benchmark.js';

const initialHardware = { epoch: Date.UTC(2026, 11, 11, 17) / 1000, input: false, synced: true };
const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const defaultScript = join(projectRoot, 'device/burner_logger.js');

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
  constructor(directory, scriptPath = defaultScript) {
    mkdirSync(directory, { recursive: true });
    this.hardwareFile = join(directory, 'hardware.json');
    const hardware = existsSync(this.hardwareFile)
      ? checkHardware(JSON.parse(readFileSync(this.hardwareFile, 'utf8')))
      : initialHardware;
    const filename = resolve(scriptPath);
    this.script = relative(projectRoot, filename);
    this.burnerLab = filename === defaultScript;
    const scriptId = createHash('sha256').update(this.script).digest('hex');
    const storageFile = this.burnerLab ? 'script-storage.json' : join('scripts', scriptId + '.json');
    this.storage = new Storage(join(directory, storageFile));
    this.logs = [];
    const scriptConsole = {};
    for (const level of ['log', 'warn', 'error']) {
      scriptConsole[level] = (...args) => {
        const message = format(...args);
        console[level]('[SCRIPT] ' + message);
        this.logs.push({ level, message: message.slice(0, 4096) });
        if (this.logs.length > 200) this.logs.shift();
      };
    }
    this.runtime = new Runtime({ ...hardware, filename, scriptConsole, storage: this.storage,
      scriptSource: readFileSync(filename, 'utf8') });
    if (this.burnerLab) this.formats = benchmark();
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

  deviceState() {
    const rt = this.runtime;
    return { script: this.script, input: rt.input, epoch: rt.epoch, synced: rt.synced,
      running: rt.running, sys: rt.sys(), console: this.logs };
  }

  state() {
    if (!this.burnerLab) return this.deviceState();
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
