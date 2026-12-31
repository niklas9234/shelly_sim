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

function phone(r, time) {
  return r.rpc('Script.SyncBurnerClock', {epoch: time}).accepted;
}

test('offline default ignores numeric system time and dates completed and active runs', t => {
  const {runtime:r} = device(t, true);
  assert.equal(status(r).time_synced, false);
  cycle(r, 10);
  assert.deepEqual(log(r).runs, [{seq:1,start:null,end:null,duration:10}]);
  assert.deepEqual(log(r,{from:0}).runs, []);
  r.setInput(true);
  r.advance(5);
  assert.throws(() => phone(r, 123));
  assert.equal(phone(r, epoch+115), true);
  assert.equal(status(r).current_start, epoch+110);
  assert.equal(phone(r, epoch+999), false);
  r.advance(7);
  r.setInput(false);
  assert.deepEqual(log(r).runs, [
    {seq:1,start:epoch+100,end:epoch+110},
    {seq:2,start:epoch+110,end:epoch+122}
  ]);
  assert.equal(phone(r,epoch),false);
  assert.equal(phone(r,epoch+130),true);
  assert.equal(status(r).logger_epoch,epoch+130);
});

test('older boots retain durations without invented dates, including across block boundaries', t => {
  const {runtime:r} = device(t, true);
  cycle(r, 5);
  r.restart({synced:false});
  for(let i=0;i<80;i++) cycle(r, 10);
  assert.equal(phone(r,epoch+800),true);
  r.restart();
  assert.equal(status(r).time_synced,false);
  assert.equal(status(r).storage_ok,true);
  const rows=log(r,{limit:100}).runs;
  assert.equal(rows[0].duration,5);
  assert.equal(rows[0].start,null);
  assert.equal(rows[1].start,epoch);
  assert.equal(rows[80].end,epoch+800);
  cycle(r,20);
  assert.equal(phone(r,epoch+810),false);
  assert.equal(phone(r,epoch+820),true);
});

test('interrupted dating retains every duration without redating a previous boot', t => {
  const {runtime:r} = device(t, true);
  for (let i=0; i<110; i++) cycle(r, 7);
  r.crashAfter(1);
  assert.throws(() => phone(r, epoch+770));
  r.restart();
  assert.equal(phone(r, epoch+900), true);
  const rows = [...log(r, {limit:100}).runs, ...log(r, {cursor:100}).runs];
  assert.equal(rows.length, 110);
  assert.equal(rows[0].start, epoch);
  assert.equal(rows.at(-1).start, null);
  assert.ok(rows.every(row => (row.duration ?? (row.end-row.start)) === 7));
});

test('offline ring retains 810 complete runs and slides by one across physical rotations',t=>{
  const {runtime:r,storage}=device(t,true);
  for(let i=1;i<=925;i++){
    cycle(r,600);
    r.advance(3000);
    if(i>=810){
      const s=status(r);
      assert.equal(s.oldest_seq,i-809);
      assert.equal(s.stored_runs,810);
      assert.equal(s.estimated_remaining,0);
      assert.equal(log(r,{limit:1}).runs[0].seq,i-809);
    }
  }
  assert.equal(storage.length,12);
  assert.equal(phone(r,epoch+925*3600),true);
  r.restart();
  assert.equal(status(r).storage_ok,true);
  assert.equal(status(r).oldest_timestamp,epoch+115*3600);
  assert.equal(log(r,{limit:1}).runs[0].seq,116);
  assert.equal(log(r,{cursor:924}).runs[0].end,epoch+924*3600+600);
});
