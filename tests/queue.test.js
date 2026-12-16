import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enqueue, drainQueue } from '../js/core/queue.js';
import { newCapture } from '../js/core/items.js';

const now = new Date(2026, 11, 16, 9, 0);
const cap = (text) => newCapture({ kind: 'texto', text }, now);
const ok = (items) => new Map(items.map((i) => [i.id, { pieces: [{ type: 'tarea', title: i.original.text, confidence: 0.9 }] }]));

test('drainQueue no duplica', async () => {
  const a = cap('pan');
  const q = enqueue(enqueue([], a), a);
  assert.equal(q.length, 1);
  const seen = [];
  const saved = [];
  const rest = await drainQueue(q, { classifyBatch: async (items) => { seen.push(...items.map((i) => i.id)); return ok(items); }, save: async (p) => saved.push(...p) });
  assert.deepEqual(seen, [a.id]);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].status, 'clasificado');
  assert.deepEqual(rest, []);
});

test('classifyBatch null deja la cola igual', async () => {
  const q = [cap('a'), cap('b')];
  const rest = await drainQueue(q, { classifyBatch: async () => null, save: async () => assert.fail('no debe guardar') });
  assert.deepEqual(rest, q);
});

test('lotes de 5 y lo que falla al guardar queda', async () => {
  const q = [1, 2, 3, 4, 5, 6, 7].map((n) => cap(`t${n}`));
  let calls = 0;
  const rest = await drainQueue(q, {
    classifyBatch: async (items) => { calls++; return ok(items); },
    save: async (p) => { if (p[0].title === 't3') throw new Error('offline'); },
  });
  assert.equal(calls, 2);
  assert.deepEqual(rest.map((i) => i.original.text), ['t3']);
});

test('sin resultado para un id, ese queda', async () => {
  const a = cap('a'), b = cap('b');
  const rest = await drainQueue([a, b], { classifyBatch: async () => new Map([[a.id, { pieces: [{ type: 'idea', title: 'A', confidence: 0.9 }] }]]), save: async () => {} });
  assert.deepEqual(rest.map((i) => i.id), [b.id]);
});
