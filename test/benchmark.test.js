import assert from 'node:assert/strict';
import test from 'node:test';
import { benchmark } from '../src/benchmark.js';

test('Benchmark enthält vier reproduzierbare Blockgrößen inklusive Prüfsumme', () => {
  const results = benchmark();
  assert.deepEqual(results, [
    { name: 'JSON-Objekte', count: 21, bytes: 999 },
    { name: 'JSON-Arrays', count: 37, bytes: 1011 },
    { name: 'CSV', count: 40, bytes: 1009 },
    { name: 'Delta', count: 93, bytes: 1020 },
  ]);
  assert.deepEqual(benchmark(), results);
});
