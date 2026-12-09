import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Storage } from '../src/runtime/storage.js';

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'shelly-storage-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, '.sim', 'script-storage.json');
  return { file, storage: new Storage(file) };
}

test('Storage begrenzt auf 12 Keys, volle Stores erlauben Updates und Löschungen', t => {
  const { storage } = setup(t);
  for (let i = 0; i < 12; i++) storage.setItem('k' + i, 'v');
  assert.equal(storage.length, 12);
  assert.throws(() => storage.setItem('k12', 'v'), /12/);
  storage.setItem('k11', 'neu');
  assert.equal(storage.getItem('k11'), 'neu');
  storage.removeItem('k11');
  assert.equal(storage.getItem('k11'), null);
  storage.setItem('__proto__', '');
  assert.equal(storage.getItem('__proto__'), '');
  assert.equal(new Set(Array.from({ length: 12 }, (_, i) => storage.key(i))).size, 12);
  assert.equal(storage.key(12), null);
  storage.clear();
  assert.equal(storage.length, 0);
  assert.equal(storage.key(0), null);
});

test('UTF-8-Bytegrenzen gelten einschließlich des Grenzwerts', t => {
  const { storage } = setup(t);
  const key = 'ä'.repeat(8);
  const value = '🌍'.repeat(256);
  storage.setItem(key, value);
  assert.throws(() => storage.setItem(key + 'a', 'x'), /16 Byte/);
  assert.throws(() => storage.setItem(key, value + 'x'), /1024 Byte/);
  assert.throws(() => storage.setItem('k', 42), /String/);
  assert.equal(storage.length, 1);
  assert.equal(storage.getItem(key), value);
});

test('Ein neuer Node-Prozess liest den letzten abgeschlossenen Schreibvorgang', t => {
  const { file, storage } = setup(t);
  const moduleUrl = new URL('../src/runtime/storage.js', import.meta.url).href;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e',
    'const { Storage } = await import(process.argv[1]); new Storage(process.argv[2]).setItem("lauf", "17");',
    moduleUrl, file], { encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr);
  assert.equal(new Storage(file).getItem('lauf'), '17');
  storage.removeItem('lauf');
  assert.equal(new Storage(file).getItem('lauf'), null);
});

test('Defekte äußere Datei bleibt auch bei Schreibversuch für die Diagnose erhalten', t => {
  const { file, storage } = setup(t);
  storage.setItem('k', 'v');
  for (const damaged of ['{broken', 'null', '[]', '{"k":3}']) {
    writeFileSync(file, damaged);
    assert.throws(() => new Storage(file), /Beschädigte Storage-Datei/);
    assert.throws(() => storage.setItem('k', 'neu'), /Beschädigte Storage-Datei/);
    assert.equal(readFileSync(file, 'utf8'), damaged);
  }
});
