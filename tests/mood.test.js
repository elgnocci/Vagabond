import { test } from 'node:test';
import assert from 'node:assert/strict';
import { andyMood } from '../js/core/mood.js';

const item = (o) => ({ id: 'a', due: null, doneAt: null, archivedAt: null, snoozedUntil: null, ...o });

test('tres días sin abrir: feliz de verte, aunque sea de noche', () => {
  const now = new Date(2026, 11, 16, 21, 0);
  assert.equal(andyMood({ now, items: [], lastOpenAt: new Date(2026, 11, 13, 20, 0).toISOString() }), 'feliz_de_verte');
});

test('de noche duerme', () => {
  const now = new Date(2026, 11, 16, 21, 0);
  assert.equal(andyMood({ now, items: [], lastOpenAt: new Date(2026, 11, 16, 8, 0).toISOString() }), 'durmiendo');
});

test('con algo vencido se preocupa', () => {
  const now = new Date(2026, 11, 16, 11, 0);
  assert.equal(andyMood({ now, items: [item({ due: '2026-12-15' })], lastOpenAt: null }), 'preocupado');
});

test('sin vencidos está contento', () => {
  const now = new Date(2026, 11, 16, 11, 0);
  assert.equal(andyMood({ now, items: [item({ due: '2026-12-20' })], lastOpenAt: null }), 'contento');
});

test('un vencido archivado o pospuesto no cuenta', () => {
  const now = new Date(2026, 11, 16, 11, 0);
  const items = [item({ due: '2026-12-15', archivedAt: 'x' }), item({ due: '2026-12-15', snoozedUntil: { date: '2026-12-17', time: null } })];
  assert.equal(andyMood({ now, items, lastOpenAt: null }), 'contento');
});
