import assert from 'node:assert/strict';
import test from 'node:test';
import { cycle, device, epoch, log, status } from '../test-support/logger.js';

for (const key of ['metaA', 'metaB']) {
  test(`loss of ${key} recovers from its sibling and valid blocks`, t => {
    const { runtime, storage } = device(t);
    cycle(runtime, 9);
    cycle(runtime, 2);
    const expected = log(runtime).runs;
    assert.ok(storage.getItem('metaA'));
    assert.ok(storage.getItem('metaB'));
    storage.setItem(key, 'bad metadata');
    runtime.restart();
    assert.deepEqual(log(runtime).runs, expected);
    assert.ok(status(runtime).recovery_warning);
    cycle(runtime, 4);
    assert.equal(status(runtime).newest_seq, 3);
  });
}

test('valid blocks rebuild the index when both metadata copies are unreadable', t => {
  const { runtime, storage } = device(t);
  for (let i = 0; i < 7; i++) cycle(runtime, i + 1);
  const expected = log(runtime).runs;
  storage.setItem('metaA', '{');
  storage.setItem('metaB', '');
  runtime.restart();
  assert.deepEqual(log(runtime).runs, expected);
  assert.equal(status(runtime).stored_runs, expected.length);
  assert.ok(status(runtime).recovery_warning);
  cycle(runtime, 8);
  assert.equal(log(runtime).runs.at(-1).seq, 8);
});

test('block checksum detects corruption even when edited timestamps are plausible', t => {
  const { runtime, storage } = device(t);
  cycle(runtime, 10);
  const original = storage.getItem('b0');
  // Still a valid end timestamp, with exactly the original payload length.
  const corrupted = original.replace(String(epoch + 10), String(epoch + 11));
  assert.notEqual(corrupted, original);
  storage.setItem('b0', corrupted);
  runtime.restart();
  assert.deepEqual(log(runtime).runs, []);
  assert.equal(status(runtime).storage_ok, false);
  assert.ok(status(runtime).recovery_warning);
});

test('power loss while committing a run exposes interrupted update and cannot duplicate it', t => {
  const { runtime } = device(t);
  cycle(runtime, 3);
  runtime.advance(2);
  runtime.setInput(true);
  runtime.advance(10);
  runtime.crashAfter(1);
  assert.throws(() => runtime.setInput(false));
  assert.equal(runtime.running, false);
  runtime.restart({ input: false, synced: true });
  const recovered = log(runtime).runs;
  assert.deepEqual(recovered[0], { seq: 1, start: epoch, end: epoch + 3 });
  // Depending on write order the second observation may be present or incomplete.
  assert.ok(status(runtime).recovery_warning, 'recovery must report the interrupted write');
  assert.ok(recovered.length <= 2);
  if (recovered.length === 2) {
    assert.deepEqual(recovered[1], { seq: 2, start: epoch + 5, end: epoch + 15 });
  }
  assert.equal(status(runtime).current_start, null);
  runtime.restart();
  assert.deepEqual(log(runtime).runs, recovered);
});

test('rotation evicts the oldest block and preserves an explicitly incomplete, contiguous history', t => {
  const { runtime, storage } = device(t);
  let generated = 0;
  // Use real encoded records. Stop at the first page-sized batch that rotated.
  while (generated < 2000 && !status(runtime).history_truncated) {
    for (let i = 0; i < 20; i++) cycle(runtime, 1);
    generated += 20;
  }
  const rotated = status(runtime);
  assert.equal(rotated.history_truncated, true);
  assert.equal(rotated.newest_seq, generated);
  assert.ok(rotated.oldest_seq > 1);
  assert.equal(storage.length, 12);
  const seqs = [];
  let cursor = 0;
  do {
    const page = log(runtime, { limit: 50, cursor });
    seqs.push(...page.runs.map(run => run.seq));
    assert.ok(page.next_cursor === null || page.next_cursor > cursor);
    cursor = page.next_cursor;
  } while (cursor !== null);
  assert.deepEqual(seqs, Array.from({ length: generated - rotated.oldest_seq + 1 }, (_, i) => rotated.oldest_seq + i));
  assert.equal(rotated.stored_runs, seqs.length);
  runtime.restart();
  assert.equal(status(runtime).oldest_seq, rotated.oldest_seq);
  assert.equal(status(runtime).history_truncated, true);
});

// Construct internally checksummed fixtures. These must reach semantic validation.
function checkedBlock(rows) {
  const payload = rows.map(row => row.join(',')).join(';');
  let a = 1;
  let b = 0;
  for (const byte of Buffer.from(payload, 'ascii')) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return `${b * 65536 + a}|${payload}`;
}

for (const [label, rows] of [
  ['negative duration', [[1, epoch + 1, epoch]]],
  ['duplicate sequence', [[1, epoch, epoch + 1], [1, epoch + 2, epoch + 3]]],
  ['descending sequences', [[2, epoch, epoch + 1], [1, epoch + 2, epoch + 3]]],
  ['overlapping intervals', [[1, epoch, epoch + 4], [2, epoch + 3, epoch + 5]]],
  ['sequence gap', [[1, epoch, epoch + 1], [3, epoch + 2, epoch + 3]]],
]) {
  test(`structural validation flags ${label} with an intact checksum`, t => {
    const { runtime, storage } = device(t);
    cycle(runtime, 1);
    assert.equal(storage.getItem('b0'), checkedBlock([[1, epoch, epoch + 1]]));
    storage.setItem('b0', checkedBlock(rows));
    runtime.restart();
    const state = status(runtime);
    assert.ok(state.recovery_warning);
    assert.ok(!state.storage_ok || state.history_truncated);
    const returned = log(runtime).runs;
    for (let i = 0; i < returned.length; i++) {
      assert.ok(returned[i].end >= returned[i].start);
      if (i) {
        assert.ok(returned[i].seq > returned[i - 1].seq);
        assert.ok(returned[i].start >= returned[i - 1].end);
      }
    }
  });
}

for (const key of ['metaA', 'metaB']) {
  test(`open start survives single corrupt metadata replica ${key}`, t => {
    const { runtime, storage } = device(t);
    cycle(runtime, 4);
    runtime.advance(2);
    runtime.setInput(true);
    runtime.advance(11);
    storage.setItem(key, 'damaged');
    runtime.restart({ input: true, synced: false });
    assert.equal(status(runtime).current_start, epoch + 6);
    assert.ok(status(runtime).recovery_warning);
    runtime.advance(5);
    runtime.setSynced(true);
    runtime.setInput(false);
    assert.deepEqual(log(runtime).runs, [
      { seq: 1, start: epoch, end: epoch + 4 },
      { seq: 2, start: epoch + 6, end: epoch + 22 },
    ]);
  });
}

for (const writes of [2, 3]) {
  test(`power cut after block plus ${writes - 1} metadata writes recovers exact committed run`, t => {
    const { runtime, storage } = device(t);
    runtime.setInput(true);
    runtime.advance(6);
    runtime.crashAfter(writes);
    assert.throws(() => runtime.setInput(false), { code: 'SIM_CRASH' });
    assert.equal(storage.getItem('metaA') === storage.getItem('metaB'), writes === 3);
    runtime.restart();
    assert.deepEqual(log(runtime).runs, [{ seq: 1, start: epoch, end: epoch + 6 }]);
    assert.equal(status(runtime).current_start, null);
    if (writes === 2) assert.ok(status(runtime).recovery_warning);
    assert.equal(storage.getItem('metaA'), storage.getItem('metaB'));
    cycle(runtime, 5);
    assert.equal(status(runtime).newest_seq, 2);
  });
}

test('cutting power immediately after replacing oldest block recovers both true history bounds', t => {
  const { runtime, storage } = device(t);
  // Arm the cut only when b0 is actually replaced, independently of row widths.
  const setItem = storage.setItem.bind(storage);
  let discardedLast;
  storage.setItem = function (key, value) {
    if (key === 'b0' && storage.getItem('b9') !== null) {
      const previous = storage.getItem('b0').split('|')[1].split(';');
      discardedLast = Number(previous.at(-1).split(',')[0]);
      runtime.crashAfter(1);
    }
    setItem(key, value);
  };
  let edges = 0;
  assert.throws(() => {
    while (runtime.running && edges < 2000) {
      edges++;
      cycle(runtime);
    }
  }, { code: 'SIM_CRASH' });
  storage.setItem = setItem;
  runtime.restart();
  const recovered = status(runtime);
  assert.equal(recovered.history_truncated, true);
  assert.equal(recovered.storage_ok, true);
  assert.ok(recovered.recovery_warning);
  assert.equal(recovered.oldest_seq, discardedLast + 1);
  assert.equal(recovered.newest_seq, edges);
  assert.equal(recovered.stored_runs, edges - discardedLast);
  assert.equal(recovered.current_start, null);
  assert.deepEqual(log(runtime, { cursor: edges - 1 }).runs, [
    { seq: edges, start: epoch + edges - 1, end: epoch + edges },
  ]);
  cycle(runtime, 3);
  assert.equal(status(runtime).newest_seq, edges + 1);
});

for (const fault of ['checksum','missing']) {
  test('compact offline log detects '+fault+' before reporting healthy storage', t=>{
    const {runtime,storage}=device(t,true);
    for(let i=0;i<185;i++)cycle(runtime,10);
    const raw=storage.getItem('b1');
    assert.match(raw,/\|@51:/);
    if(fault==='missing')storage.removeItem('b1');
    else storage.setItem('b1',raw.slice(0,-1)+'!');
    runtime.restart();
    assert.equal(status(runtime).storage_ok,false);
    assert.equal(status(runtime).recording_paused,true);
    assert.match(status(runtime).recovery_warning,/checksum|Gap/i);
  });
}
