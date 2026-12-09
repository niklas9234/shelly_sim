import { randomUUID } from 'node:crypto';
import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const MAX_ENTRIES = 12;
const KEY_BYTES = 16;
const VALUE_BYTES = 1024;

function checkString(value, name, maxBytes) {
  if (typeof value !== 'string') {
    throw new TypeError(`Script.storage: ${name} muss ein String sein.`);
  }
  if (Buffer.byteLength(value, 'utf8') > maxBytes) {
    throw new RangeError(`Script.storage: ${name} darf höchstens ${maxBytes} Byte belegen.`);
  }
}

function checkCount(count) {
  if (count > MAX_ENTRIES) {
    throw new RangeError(`Script.storage: maximal ${MAX_ENTRIES} Einträge pro Script.`);
  }
}

// One file belongs to one script. A simulator instance is its sole writer.
export class Storage {
  #file;

  constructor(file) {
    this.#file = resolve(file);
    this.#read();
  }

  #read() {
    let source;
    try {
      source = readFileSync(this.#file, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return new Map();
      throw error;
    }
    try {
      const data = JSON.parse(source);
      if (data === null || typeof data !== 'object' || Array.isArray(data)) {
        throw new TypeError('JSON-Objekt mit Stringwerten erwartet');
      }
      const entries = Object.entries(data);
      checkCount(entries.length);
      for (const [key, value] of entries) {
        checkString(key, 'Key', KEY_BYTES);
        checkString(value, 'Value', VALUE_BYTES);
      }
      return new Map(entries);
    } catch (cause) {
      throw new Error(`Beschädigte Storage-Datei ${this.#file}: ${cause.message}`, { cause });
    }
  }

  #write(entries) {
    mkdirSync(dirname(this.#file), { recursive: true });
    const temp = `${this.#file}.${randomUUID()}.tmp`;
    const fd = openSync(temp, 'wx', 0o600);
    try {
      try {
        writeFileSync(fd, JSON.stringify(Object.fromEntries(entries)), 'utf8');
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      renameSync(temp, this.#file);
    } catch (error) {
      unlinkSync(temp);
      throw error;
    }
  }

  get length() {
    return this.#read().size;
  }

  key(index) {
    if (!Number.isInteger(index) || index < 0) return null;
    return Array.from(this.#read().keys())[index] ?? null;
  }

  getItem(key) {
    checkString(key, 'Key', KEY_BYTES);
    return this.#read().get(key) ?? null;
  }

  setItem(key, value) {
    checkString(key, 'Key', KEY_BYTES);
    checkString(value, 'Value', VALUE_BYTES);
    const entries = this.#read();
    entries.set(key, value);
    checkCount(entries.size);
    this.#write(entries);
  }

  removeItem(key) {
    checkString(key, 'Key', KEY_BYTES);
    const entries = this.#read();
    if (entries.delete(key)) this.#write(entries);
  }

  clear() {
    if (this.#read().size) this.#write(new Map());
  }
}
