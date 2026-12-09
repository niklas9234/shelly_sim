import test from 'node:test';
import assert from 'node:assert/strict';
import {Clock} from '../src/runtime/clock.js';
import {Timers} from '../src/runtime/timers.js';

test('clock separates uptime, sync and UTC time', () => {
  const clock = new Clock(1000, false);
  clock.elapsedMs = clock.target(15);
  assert.deepEqual(clock.sys(), {unixtime: null, uptime: 15});
  clock.setSynced(true);
  assert.deepEqual(clock.sys(), {unixtime: 1015, uptime: 15});
  clock.setTime(60);
  assert.deepEqual(clock.sys(), {unixtime: 60, uptime: 15});
  for (const value of [-1, Infinity, NaN, '1']) assert.throws(() => clock.target(value));
});

test('timers run at virtual deadlines and can cancel or schedule peers', () => {
  const clock = new Clock(100);
  const timers = new Timers(clock, (fn, args) => fn(...args));
  const events = [];
  let repeat = timers.set(350, true, (tag) => {
    events.push([tag, clock.epoch]);
    if (events.length === 4) timers.clear(repeat);
  }, 'a');
  timers.set(700, false, () => {
    events.push(['b', clock.epoch]);
    timers.set(400, false, () => events.push(['c', clock.epoch]));
  });
  timers.advance(60);
  assert.deepEqual(events, [['a', 100.35], ['a', 100.7], ['b', 100.7], ['a', 101.05], ['c', 101.1]]);
  assert.equal(clock.epoch, 160);
});
