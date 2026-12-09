import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Runtime} from '../src/runtime/runtime.js';
import {Storage} from '../src/runtime/storage.js';

function setup(t, scriptSource) {
  const dir = mkdtempSync(join(tmpdir(), 'shelly-runtime-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const storage = new Storage(join(dir, 'device.json'));
  return {runtime: new Runtime({storage, scriptSource, epoch: 500}), storage};
}

test('component status, input edges, status handler userdata and removal', t => {
  const {runtime, storage} = setup(t, `
    var count = 0;
    var handle = Shelly.addStatusHandler(function(event, userdata) {
      count++;
      Script.storage.setItem("event", JSON.stringify([count, userdata, event]));
      if (count === 2) Shelly.removeStatusHandler(handle);
    }, 22);
    Script.addRpcHandler("Input", function(req) {
      req.result([Shelly.getComponentStatus("input:0"), Shelly.getComponentStatus("input", 3)]);
    });
  `);
  assert.deepEqual(runtime.rpc('Script.Input'), [{id: 0, state: false}, {id: 3, state: false}]);
  runtime.setInput(false);
  assert.equal(storage.getItem('event'), null);
  runtime.setInput(true);
  runtime.setInput(true);
  assert.deepEqual(JSON.parse(storage.getItem('event')), [
    1, 22, {component: 'input:0', name: 'input', id: 0, delta: {id: 0, state: true}, ts: 500}
  ]);
  runtime.advance(2);
  runtime.setInput(false);
  runtime.setInput(true);
  const event = JSON.parse(storage.getItem('event'));
  assert.equal(event[0], 2);
  assert.equal(event[2].ts, 502);
});

test('restart creates new globals, handlers and timers and keeps storage and physical level', t => {
  const {runtime, storage} = setup(t, `
    var count = 0;
    Shelly.addStatusHandler(function() { count++; });
    Script.addRpcHandler("Count", function(req) { req.result(count); });
    if (Script.storage.getItem("booted") === null) {
      Script.addRpcHandler("FirstBoot", function(req) { req.result(true); });
      Timer.set(2000, true, function() { Script.storage.setItem("ticked", "yes"); });
      Shelly.addStatusHandler(function() { Script.storage.setItem("first", "yes"); });
      Script.storage.setItem("booted", "yes");
    }
  `);
  runtime.setInput(true);
  runtime.advance(1);
  assert.equal(runtime.rpc('Script.Count'), 1);
  storage.removeItem('first');
  runtime.restart({synced: false});
  assert.equal(runtime.rpc('Script.Count'), 0);
  assert.throws(() => runtime.rpc('Script.FirstBoot'), {code: -32601});
  assert.equal(runtime.input, true);
  assert.deepEqual(runtime.sys(), {unixtime: null, uptime: 0});
  runtime.advance(10);
  runtime.setInput(false);
  runtime.setSynced(true);
  assert.deepEqual(runtime.sys(), {unixtime: 511, uptime: 10});
  assert.equal(storage.getItem('booted'), 'yes');
  assert.equal(storage.getItem('first'), null);
  assert.equal(storage.getItem('ticked'), null);
});

test('RPC params, userdata, explicit errors and removal', t => {
  const {runtime} = setup(t, `
    var h = Script.addRpcHandler("Demo", function(req, params, u) {
      if (params.error) req.error(-32602, "bad parameter");
      else req.result([params.n, u, typeof process, typeof require]);
    }, 'data');
    Script.addRpcHandler("Remove", function(req) { Script.removeRpcHandler(h); req.result(true); });
  `);
  assert.deepEqual(runtime.rpc('Script.Demo', {n: 7}), [7, 'data', 'undefined', 'undefined']);
  assert.throws(() => runtime.rpc('Script.Demo', {error: true}), {code: -32602});
  assert.equal(runtime.running, true);
  assert.equal(runtime.rpc('Script.Remove'), true);
  assert.throws(() => runtime.rpc('Script.Demo'), {code: -32601});
});

test('limits for timers, status and RPC registrations', t => {
  for (const expression of ['Timer.set(1, false, fn)', 'Shelly.addStatusHandler(fn)', 'Script.addRpcHandler("M" + i, fn)']) {
    assert.throws(() => setup(t, 'function fn() {} for (var i = 0; i < 6; i++) ' + expression), /Maximum 5/);
  }
});

test('crash interrupts a series of writes, stops timers/RPC and allows reboot', t => {
  const {runtime, storage} = setup(t, `
    Shelly.addStatusHandler(function() {
      Script.storage.setItem("one", "a");
      Script.storage.setItem("two", "b");
      Script.storage.setItem("three", "c");
    });
    Timer.set(1000, true, function() { Script.storage.setItem("timer", "ticked"); });
    Script.addRpcHandler("OK", function(req) { req.result(true); });
  `);
  runtime.crashAfter(2);
  assert.throws(() => runtime.setInput(true), {code: 'SIM_CRASH'});
  assert.equal(runtime.running, false);
  assert.throws(() => runtime.rpc('Script.OK'), {code: -32000});
  runtime.advance(5);
  assert.equal(storage.getItem('timer'), null);
  assert.equal(storage.getItem('one'), 'a');
  assert.equal(storage.getItem('two'), 'b');
  assert.equal(storage.getItem('three'), null);
  runtime.restart();
  assert.equal(runtime.rpc('Script.OK'), true);
  runtime.advance(1);
  assert.equal(storage.getItem('timer'), 'ticked');
});
