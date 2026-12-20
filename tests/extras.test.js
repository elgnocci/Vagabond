import { test } from 'node:test';
import assert from 'node:assert/strict';
import { correctionOf, addExample, libraryGroups, pickResurface, markSeen, nextSuggestion, mergeInto, shouldCloseWeek, weekSummary, weekText, MAX_EXAMPLES } from '../js/core/extras.js';
import { cleanChatAction, applyChatAction } from '../js/core/chat.js';
import { searchItems } from '../js/core/search.js';

let n = 0;
const item = (o = {}) => ({
  id: `x${++n}`, createdAt: new Date(2026, 11, 1).toISOString(), status: 'clasificado', type: 'tarea', title: `Cosa ${n}`,
  area: null, project: null, due: null, time: null, doneAt: null, archivedAt: null, snoozedUntil: null, tags: [],
  original: { kind: 'texto', text: `texto ${n}` }, ...o,
});

test('corrección: solo cuando cambia tipo, área o fecha', () => {
  const a = item({ type: 'nota', original: { text: 'comprar pan mañana' } });
  assert.equal(correctionOf(a, { ...a, title: 'Otro título' }), null);
  const ex = correctionOf(a, { ...a, type: 'tarea', area: 'Casa' });
  assert.equal(ex.texto, 'comprar pan mañana');
  assert.equal(ex.andy.tipo, 'nota');
  assert.equal(ex.correcto.tipo, 'tarea');
  assert.equal(ex.correcto.area, 'Casa');
});

test('ejemplos: sin repetidos y como máximo 20', () => {
  let list = [];
  for (let i = 0; i < 25; i++) list = addExample(list, { texto: `t${i % 22}`, correcto: {} });
  assert.equal(list.length, MAX_EXAMPLES);
  assert.equal(new Set(list.map((e) => e.texto)).size, list.length);
  assert.equal(addExample(list, null), list);
});

test('biblioteca: áreas, proyectos, ideas, notas, destacadas y archivado', () => {
  const items = [
    item({ area: 'Casa' }), item({ type: 'idea', area: 'Casa', starred: true }), item({ type: 'nota', project: 'Huerto' }),
    item({ archivedAt: '2026-12-10T10:00:00Z' }), item({ status: 'pendiente', title: null }),
  ];
  const g = libraryGroups(items, [{ id: 'p', kind: 'proyecto', name: 'Huerto' }, { id: 'a', kind: 'area', name: 'Salud' }]);
  assert.deepEqual(g.areas.map((a) => [a.name, a.items.length]), [['Casa', 2], ['Salud', 0]]);
  assert.equal(g.projects[0].items.length, 1);
  assert.equal(g.ideas.length, 1);
  assert.equal(g.notes.length, 1);
  assert.equal(g.starred.length, 1);
  assert.equal(g.archived.length, 1);
});

test('búsqueda puede incluir lo archivado', () => {
  const a = item({ title: 'Receta de pan amasado', archivedAt: '2026-12-10T10:00:00Z' });
  assert.equal(searchItems([a], 'pan amasado').length, 0);
  assert.equal(searchItems([a], 'pan amasado', { includeArchived: true }).length, 1);
});

test('Resurge: una por día, se mantiene la de hoy y no se repite seguido', () => {
  const a = item({ starred: true, type: 'idea' }), b = item({ starred: true, type: 'nota' });
  assert.equal(pickResurface([item()], '2026-12-21'), null);
  const first = pickResurface([a, b], '2026-12-21');
  let seen = markSeen({}, first.id, '2026-12-21');
  assert.equal(pickResurface([a, b], '2026-12-21', seen).id, first.id);
  const second = pickResurface([a, b], '2026-12-22', seen);
  assert.notEqual(second.id, first.id);
  seen = markSeen(seen, second.id, '2026-12-22');
  assert.equal(pickResurface([a, b], '2026-12-23', seen), null); // las dos se vieron hace poco
  assert.equal(pickResurface([a, b], '2026-12-28', seen).id, first.id);
});

test('sugerencias: une lo repetido y propone archivar tareas olvidadas, nunca ideas ni notas', () => {
  const now = new Date(2026, 11, 30, 10);
  const a = item({ title: 'Llamar al veterinario por la vacuna', createdAt: '2026-12-20T10:00:00Z' });
  const b = item({ title: 'Llamar veterinario vacuna', createdAt: '2026-12-22T10:00:00Z' });
  const s = nextSuggestion([a, b], now);
  assert.equal(s.kind, 'unir');
  assert.deepEqual(s.ids, [a.id, b.id]);
  const old = item({ title: 'Ordenar el garaje', createdAt: '2026-11-20T10:00:00Z' });
  const idea = item({ type: 'idea', title: 'Aprender cerámica', createdAt: '2026-11-01T10:00:00Z' });
  const touched = item({ title: 'Arreglar la bici', createdAt: '2026-11-01T10:00:00Z', touchedAt: '2026-12-25T10:00:00Z' });
  const s2 = nextSuggestion([a, b, old, idea, touched], now, { dismissed: [s.key] });
  assert.equal(s2.kind, 'archivar');
  assert.deepEqual(s2.ids, [old.id]);
  assert.equal(nextSuggestion([old], now, { keepIds: [old.id] }), null);
  const [keep, drop] = mergeInto(a, { ...b, tags: ['andy'] }, now);
  assert.deepEqual(keep.tags, ['andy']);
  assert.ok(drop.archivedAt);
  assert.equal(drop.mergedInto, a.id);
});

test('cierre semanal: domingo de noche, una vez', () => {
  const sun = new Date(2026, 11, 20, 21);
  assert.equal(shouldCloseWeek(sun, 'noche', null), true);
  assert.equal(shouldCloseWeek(sun, 'noche', '2026-12-20'), false);
  assert.equal(shouldCloseWeek(new Date(2026, 11, 21, 21), 'noche', null), false);
  const items = [item({ doneAt: new Date(2026, 11, 18).toISOString() }), item({ due: '2026-12-23' }), item({ due: '2026-12-10' })];
  const sum = weekSummary(items, { day: '2026-12-20', doneIds: [], history: { '2026-12-18': { done: 3 } } }, sun);
  assert.deepEqual(sum, { done: 1, daysMet: 1, upcoming: 1, overdue: 1 });
  assert.match(weekText(sum, 2), /Cierre de la semana/);
});

test('chat: armar la lista del día y destacar', () => {
  const now = new Date(2026, 11, 21, 8);
  const a = item();
  const hoy = cleanChatAction({ kind: 'hoy', ids: [a.id, 'nope'], texts: ['Llamar al banco', '', 3] }, [a], now);
  assert.deepEqual(hoy, { kind: 'hoy', ids: [a.id], texts: ['Llamar al banco'] });
  assert.deepEqual(cleanChatAction({ kind: 'hoy', ids: [], texts: [] }, [a], now), { kind: 'ninguna' });
  const star = cleanChatAction({ kind: 'destacar', id: a.id }, [a], now);
  assert.equal(applyChatAction(star, a, now).starred, true);
});
