import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchItems } from '../js/core/search.js';
import { cleanChatAction, needsConfirm, applyChatAction, cleanCites } from '../js/core/chat.js';

const now = new Date(2026, 11, 16, 10, 0);
let n = 0;
const item = (o) => ({ id: `i${++n}`, createdAt: now.toISOString(), title: '', tags: [], area: null, project: null, summary: null, original: { text: '' }, due: null, time: null, dueSource: null, doneAt: null, archivedAt: null, snoozedUntil: null, repeat: null, ...o });

test('searchItems encuentra por palabras sin tildes y raíces', () => {
  const a = item({ title: 'Comprar regalo para la Cata', summary: 'Libro de cocina' });
  const b = item({ title: 'Huerto: comprar tierra', project: 'Huerto' });
  const c = item({ title: 'Llamar al dentista', archivedAt: 'x' });
  assert.deepEqual(searchItems([a, b, c], '¿Qué anoté sobre el regalo de la Cata?').map((i) => i.id), [a.id]);
  assert.deepEqual(searchItems([a, b], 'cocina').map((i) => i.id), [a.id]);
  assert.deepEqual(searchItems([a, b], 'huertos').map((i) => i.id), [b.id]);
  assert.deepEqual(searchItems([a, b, c], 'dentista'), []);
  assert.deepEqual(searchItems([a, b], 'qué hay'), []);
});

test('cleanChatAction valida ids, fechas y tipos', () => {
  const t = item({ title: 'Dentista' });
  const items = [t];
  assert.deepEqual(cleanChatAction({ kind: 'posponer', id: t.id, date: '2026-12-21' }, items, now), { kind: 'posponer', id: t.id, date: '2026-12-21', time: null });
  assert.deepEqual(cleanChatAction({ kind: 'posponer', id: 'nada', date: '2026-12-21' }, items, now), { kind: 'ninguna' });
  assert.deepEqual(cleanChatAction({ kind: 'posponer', id: t.id, date: '2026-12-01' }, items, now), { kind: 'ninguna' });
  assert.deepEqual(cleanChatAction({ kind: 'borrar', id: t.id }, items, now), { kind: 'ninguna' });
  assert.deepEqual(cleanChatAction({ kind: 'capturar', text: ' pan ' }, items, now), { kind: 'capturar', text: 'pan' });
  assert.deepEqual(cleanChatAction({ kind: 'hecho', id: t.id }, items, now), { kind: 'hecho', id: t.id });
});

test('mover una fecha puesta por el usuario pide confirmación', () => {
  const mine = item({ due: '2026-12-18', dueSource: 'usuario' });
  const auto = item({ due: '2026-12-18', dueSource: 'auto' });
  const act = { kind: 'fecha', id: mine.id, date: '2026-12-20', time: null };
  assert.equal(needsConfirm(act, mine), true);
  assert.equal(needsConfirm({ ...act, id: auto.id }, auto), false);
  assert.equal(needsConfirm({ kind: 'posponer' }, mine), false);
  assert.equal(applyChatAction(act, mine, now).due, '2026-12-20');
});

test('cleanCites', () => {
  const a = item({});
  assert.deepEqual(cleanCites([a.id, 'x', a.id], [a]), [a.id]);
});

test('«mañana tengo…»: la acción manana se valida igual que hoy', () => {
  const now = new Date(2026, 11, 21, 21, 0);
  const items = [{ id: 'a', doneAt: null, archivedAt: null }];
  const a = cleanChatAction({ kind: 'manana', ids: ['a', 'zz'], texts: [' Llamar al banco '] }, items, now);
  assert.deepEqual(a, { kind: 'manana', ids: ['a'], texts: ['Llamar al banco'] });
});
