import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Simulator } from '../src/simulator.js';

test('examples start, read the device and observe edges without registering RPC', t => {
  const dir = mkdtempSync(join(tmpdir(), 'shelly-examples-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const load = name => new Simulator(dir, 'test-support/examples/' + name + '.js');
  const hello = load('01_hello');
  assert.deepEqual(hello.state().console, [{level:'log', message:'Hallo Shelly!'}]);
  hello.control('restart', {});
  assert.equal(hello.state().console.length, 2);
  const status = load('02_device_status').deviceState();
  assert.match(status.console[0].message, /input:0.*false/);
  assert.match(status.console[1].message, /sys.*unixtime/);
  const watch = load('03_input_watch');
  watch.control('input', {state:true});
  watch.control('input', {state:true});
  watch.control('advance', {seconds:60});
  assert.equal(watch.state().sys.uptime, 60);
  assert.deepEqual(watch.state().console, [{level:'log',message:'input:0.state true'}]);
});

test('script files have separate persistent storage and capture all console levels', t => {
  const dir = mkdtempSync(join(tmpdir(), 'shelly-script-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const code = "console.warn(Script.storage.length); Script.storage.setItem('test','1'); console.error('Test');";
  for (const [file, count] of [['one.js', 0], ['two.js', 0], ['one.js', 1]]) {
    const path = join(dir, file);
    writeFileSync(path, code);
    const sim = new Simulator(dir, path);
    assert.deepEqual(sim.state().console, [{level:'warn',message:String(count)}, {level:'error',message:'Test'}]);
  }
});
