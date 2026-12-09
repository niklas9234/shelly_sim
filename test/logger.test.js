import assert from 'node:assert/strict';
import test from 'node:test';
import { cycle, device, epoch, log, status } from '../test-support/logger.js';

test('input edges record a persistent start and exactly one complete raw interval', t => {
  const { runtime } = device(t);
  const initial = status(runtime);
  assert.equal(initial.stored_runs, 0);
  assert.equal(initial.input_state, false);
  assert.equal(initial.time_synced, true);
  assert.equal(initial.history_truncated, false);
  assert.equal(initial.storage_ok, true);
  assert.equal(initial.recovery_warning, null);
  runtime.setInput(true);
  assert.equal(status(runtime).current_start, epoch);
  assert.deepEqual(log(runtime).runs, []);
  runtime.advance(12);
  runtime.setInput(true);
  assert.equal(status(runtime).current_start, epoch);
  runtime.setInput(false);
  runtime.setInput(false);
  const complete = status(runtime);
  assert.equal(complete.current_start, null);
  assert.equal(complete.stored_runs, 1);
  assert.equal(complete.oldest_seq, 1);
  assert.equal(complete.newest_seq, 1);
  assert.equal(complete.oldest_timestamp, epoch);
  assert.equal(complete.newest_timestamp, epoch + 12);
  assert.deepEqual(log(runtime).runs, [{ seq: 1, start: epoch, end: epoch + 12 }]);
});

test('boot with burner off preserves history and continues the sequence', t => {
  const { runtime } = device(t);
  cycle(runtime, 10);
  runtime.advance(2);
  runtime.restart();
  cycle(runtime, 4);
  assert.deepEqual(log(runtime).runs, [
    { seq: 1, start: epoch, end: epoch + 10 },
    { seq: 2, start: epoch + 12, end: epoch + 16 },
  ]);
});

test('boot during a run keeps the original start across loss and return of time sync', t => {
  const { runtime } = device(t);
  runtime.setInput(true);
  runtime.advance(3);
  runtime.restart({ input: true, synced: false });
  assert.equal(status(runtime).current_start, epoch);
  assert.equal(status(runtime).time_synced, false);
  runtime.advance(10);
  runtime.setSynced(true);
  assert.equal(status(runtime).time_synced, true);
  runtime.setInput(false);
  assert.deepEqual(log(runtime).runs, [{ seq: 1, start: epoch, end: epoch + 13 }]);
});

test('burner that stopped while powered off has no invented end', t => {
  const { runtime } = device(t);
  runtime.setInput(true);
  runtime.advance(40);
  runtime.restart({ input: false });
  assert.equal(status(runtime).current_start, null);
  assert.ok(status(runtime).recovery_warning);
  assert.deepEqual(log(runtime).runs, []);
  cycle(runtime, 8);
  assert.deepEqual(log(runtime).runs, [{ seq: 1, start: epoch + 40, end: epoch + 48 }]);
});

test('unobserved time at either edge never becomes an invented timestamp', t => {
  const { runtime } = device(t);
  runtime.restart({ synced: false });
  cycle(runtime, 5);
  assert.equal(status(runtime).current_start, null);
  assert.deepEqual(log(runtime).runs, []);
  runtime.setSynced(true);
  runtime.setInput(true);
  runtime.advance(7);
  runtime.setSynced(false);
  runtime.setInput(false);
  assert.deepEqual(log(runtime).runs, []);
  runtime.setSynced(true);
  cycle(runtime, 1);
  assert.deepEqual(log(runtime).runs, [{ seq: 1, start: epoch + 12, end: epoch + 13 }]);
});

test('wall-clock rollback cannot produce a negative or overlapping completed run', t => {
  const { runtime } = device(t);
  cycle(runtime, 50);
  runtime.advance(10);
  runtime.setInput(true);
  runtime.setTime(epoch + 30);
  runtime.setInput(false);
  assert.ok(status(runtime).recovery_warning);
  assert.equal(status(runtime).current_start, null);
  cycle(runtime, 8);
  assert.deepEqual(log(runtime).runs, [{ seq: 1, start: epoch, end: epoch + 50 }]);
  runtime.setTime(epoch + 61);
  cycle(runtime, 2);
  assert.equal(log(runtime).runs.at(-1).start, epoch + 61);
});

test('rapid duplicate input updates and same-second runs retain unique sequences', t => {
  const { runtime } = device(t);
  for (let i = 0; i < 10; i++) {
    runtime.setInput(true);
    runtime.setInput(true);
    runtime.setInput(false);
    runtime.setInput(false);
  }
  assert.deepEqual(log(runtime).runs, Array.from({ length: 10 }, (_, i) => ({
    seq: i + 1, start: epoch, end: epoch,
  })));
});

test('time filters include runs crossing the window and paginate by exclusive sequence cursor', t => {
  const { runtime } = device(t);
  for (let i = 0; i < 4; i++) {
    cycle(runtime, 10);
    runtime.advance(10);
  }
  const window = { from: epoch + 5, to: epoch + 45 };
  const first = log(runtime, { ...window, limit: 2 });
  assert.deepEqual(first.runs.map(r => r.seq), [1, 2]);
  assert.equal(first.next_cursor, 2);
  const second = log(runtime, { ...window, limit: 2, cursor: first.next_cursor });
  assert.deepEqual(second.runs, [{ seq: 3, start: epoch + 40, end: epoch + 50 }]);
  assert.equal(second.next_cursor, null);
  assert.deepEqual(log(runtime, { from: epoch + 11, to: epoch + 19 }).runs, []);
});

test('regaining time sync while burner is on waits for a new observable rising edge', t => {
  const { runtime } = device(t);
  runtime.setSynced(false);
  runtime.setInput(true);
  runtime.advance(10);
  runtime.setSynced(true);
  assert.equal(status(runtime).current_start, null);
  runtime.advance(2);
  runtime.setInput(false);
  assert.deepEqual(log(runtime).runs, []);
  runtime.advance(1);
  cycle(runtime, 2);
  assert.deepEqual(log(runtime).runs, [{ seq: 1, start: epoch + 13, end: epoch + 15 }]);
});

test('backward clock correction inside a long run is visible even if end would exceed start', t => {
  const { runtime } = device(t);
  runtime.setInput(true);
  runtime.advance(600);
  runtime.setTime(epoch + 400);
  runtime.advance(700);
  runtime.setInput(false);
  assert.deepEqual(log(runtime).runs, []);
  const state = status(runtime);
  assert.equal(state.incomplete_interval, true);
  assert.equal(state.incomplete_start, epoch);
  assert.match(state.recovery_warning, /clock/i);
  cycle(runtime, 2);
  assert.equal(log(runtime).runs[0].seq, 1);
});
