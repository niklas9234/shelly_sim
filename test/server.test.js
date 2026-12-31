import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';

async function launch(directory, t) {
  const process = spawn(globalThis.process.execPath, ['src/server.js'], {
    env: { ...globalThis.process.env, HOST: '127.0.0.1', PORT: '0', SIM_DIR: directory },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const done = once(process, 'exit');
  t.after(async () => { if (process.exitCode === null && process.signalCode === null) process.kill(); await done; });
  let stderr = '';
  process.stderr.on('data', part => { stderr += part; });
  const base = await Promise.race([
    once(process.stdout, 'data').then(([data]) => data.toString().match(/http:\/\/localhost:(\d+)/)[0].replace('localhost', '127.0.0.1')),
    done.then(() => { throw new Error('Serverstart fehlgeschlagen: ' + stderr); })
  ]);
  return {
    stop: async () => { process.kill('SIGKILL'); await done; },
    get: path => fetch(base + path),
    post: async (path, body = {}, status = 200) => {
      const response = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const json = await response.json();
      assert.equal(response.status, status, JSON.stringify(json));
      return json;
    }
  };
}

test('Bedienoberfläche, Geräte-RPC und offener Lauf über echten Prozessabbruch', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'shelly-http-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const first = await launch(directory, t);
  const page = await first.get('/');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(await page.text(), /Brenner EIN/);
  for (const asset of ['/app.js', '/style.css']) assert.equal((await first.get(asset)).status, 200);
  const initial = await first.post('/rpc/Script.GetBurnerStatus', { id: 1 });
  assert.equal(initial.stored_runs, 0);
  await first.post('/rpc/Script.SyncBurnerClock', {epoch:1800000000});
  await first.post('/sim/input', { state: true });
  const start = (await first.post('/rpc/Script.GetBurnerStatus')).current_start;
  assert.ok(Number.isInteger(start));
  await first.post('/sim/advance', { seconds: 3600 });
  await first.stop();
  const second = await launch(directory, t);
  const resumed = await second.post('/rpc/Script.GetBurnerStatus');
  assert.equal(resumed.input_state, true);
  assert.equal(resumed.current_start, null);
  assert.equal(resumed.incomplete_interval, true);
  await second.post('/sim/input', { state: false });
  await second.post('/sim/input', { state: true });
  await second.post('/sim/advance', { seconds: 3600 });
  await second.post('/rpc/Script.SyncBurnerClock', {epoch:start+3600});
  await second.post('/sim/input', { state: false });
  const frame = await second.post('/rpc', { id: 12, src: 'test', method: 'Script.GetBurnerLog', params: { id: 1 } });
  assert.equal(frame.id, 12);
  assert.equal(frame.dst, 'test');
  assert.deepEqual(frame.result.runs, [{ seq: 1, start, end: start + 3600 }]);
  const sim = await (await second.get('/sim/state')).json();
  assert.equal(sim.status.stored_runs, 1);
  assert.equal(sim.runs.length, 1);
  assert.equal(sim.sys.uptime, 3600);
  assert.ok(sim.storage.some(row => row.key === 'b0' && row.bytes === Buffer.byteLength(row.value)));
  assert.ok(sim.capacity.estimated_remaining > 0);
  assert.equal(sim.benchmark.length, 4);
  await second.post('/sim/input', { state: 'false' }, 400);
  const missing = await second.post('/rpc/Script.Unbekannt', {}, 404);
  assert.equal(missing.code, -32601);
  const wrongSlot = await second.post('/rpc/Script.GetBurnerStatus', { id: 2 }, 400);
  assert.equal(wrongSlot.code, -32602);
  await second.post('/sim/corrupt', { key: 'b0' });
  assert.equal((await second.post('/rpc/Script.GetBurnerStatus')).storage_ok, false);
  await second.post('/sim/clear');
  assert.equal((await second.post('/rpc/Script.GetBurnerStatus')).stored_runs, 0);
});
