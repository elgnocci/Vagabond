import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyDay, rollDay, addToDay, removeFromDay, moveInDay, markDayDone, dayProgress, streak, needsReminder, syncDone, isOverfull, DAY_MAX } from '../js/core/daylist.js';

const item = (id, o = {}) => ({ id, doneAt: null, archivedAt: null, lastDoneAt: null, ...o });
const add = (list, ...ids) => ids.reduce((l, id) => addToDay(l, id).list, list);

test('hasta 5: la sexta no entra', () => {
  let l = add(emptyDay('2026-12-21'), 'a', 'b', 'c', 'd', 'e');
  const r = addToDay(l, 'f');
  assert.equal(r.ok, false);
  assert.equal(r.full, true);
  assert.equal(r.list.entries.length, DAY_MAX);
  assert.equal(addToDay(l, 'a').ok, true); // repetida: no cambia nada
});

test('orden: mover arriba y abajo, sin salirse', () => {
  let l = add(emptyDay('2026-12-21'), 'a', 'b', 'c');
  l = moveInDay(l, 'c', -1);
  assert.deepEqual(l.entries.map((e) => e.id), ['a', 'c', 'b']);
  assert.equal(moveInDay(l, 'a', -1), l);
  l = removeFromDay(l, 'c');
  assert.deepEqual(l.entries.map((e) => e.id), ['a', 'b']);
});

test('progreso: mínimo 3 cumplido', () => {
  let l = add(emptyDay('2026-12-21'), 'a', 'b', 'c', 'd');
  l = markDayDone(markDayDone(l, 'a'), 'b');
  assert.deepEqual(dayProgress(l), { done: 2, total: 4, min: 3, met: false });
  l = markDayDone(l, 'd');
  assert.equal(dayProgress(l).met, true);
  assert.equal(markDayDone(l, 'zz'), l); // fuera de la lista no cuenta
});

test('lo hecho por otro camino se sincroniza', () => {
  const l = add(emptyDay('2026-12-21'), 'a', 'b');
  const s = syncDone(l, [item('a', { doneAt: new Date(2026, 11, 21, 10).toISOString() }), item('b', { doneAt: new Date(2026, 11, 20, 10).toISOString() })]);
  assert.deepEqual(s.doneIds, ['a']);
});

test('al cambiar de día lo pendiente pasa solo, arriba y marcado, y se guarda el historial', () => {
  let l = add(emptyDay('2026-12-21'), 'a', 'b', 'c', 'd');
  l = markDayDone(l, 'a');
  const items = [item('a'), item('b'), item('c', { archivedAt: '2026-12-21T20:00:00Z' }), item('d')];
  const next = rollDay(l, items, '2026-12-22');
  assert.equal(next.day, '2026-12-22');
  assert.deepEqual(next.entries, [{ id: 'b', carried: true }, { id: 'd', carried: true }]);
  assert.deepEqual(next.history['2026-12-21'], { done: 1, size: 4 });
  assert.equal(rollDay(next, items, '2026-12-22'), next);
});

test('si se juntan más de 5 queda marcada como sobrecargada', () => {
  const l = add(emptyDay('2026-12-21'), 'a', 'b', 'c', 'd', 'e');
  const next = add(rollDay(l, ['a', 'b', 'c', 'd', 'e'].map((id) => item(id)), '2026-12-22'));
  next.entries.push({ id: 'f', carried: false });
  assert.equal(isOverfull(next), true);
});

test('racha: el fin de semana no corta; un día hábil sin cumplir sí', () => {
  // 2026-12-18 viernes, 19 sábado, 20 domingo, 21 lunes
  const history = { '2026-12-17': { done: 3, size: 5 }, '2026-12-18': { done: 4, size: 5 }, '2026-12-19': { done: 1, size: 3 } };
  const l = { ...emptyDay('2026-12-21'), history };
  assert.equal(streak(l, '2026-12-21'), 2);
  const met = { ...add(l, 'a', 'b', 'c'), doneIds: ['a', 'b', 'c'] };
  assert.equal(streak(met, '2026-12-21'), 3);
  const weekend = { ...l, history: { ...history, '2026-12-20': { done: 3, size: 3 } } };
  assert.equal(streak(weekend, '2026-12-21'), 3);
  const broken = { ...l, history: { '2026-12-17': { done: 3, size: 3 }, '2026-12-18': { done: 2, size: 3 } } };
  assert.equal(streak(broken, '2026-12-21'), 0);
});

test('aviso de las 08:00: solo días hábiles, una vez y con la lista vacía', () => {
  const mon = emptyDay('2026-12-21');
  assert.equal(needsReminder(mon, new Date(2026, 11, 21, 7, 59)), false);
  assert.equal(needsReminder(mon, new Date(2026, 11, 21, 8, 0)), true);
  assert.equal(needsReminder({ ...mon, remindedDay: '2026-12-21' }, new Date(2026, 11, 21, 9, 0)), false);
  assert.equal(needsReminder(add(mon, 'a'), new Date(2026, 11, 21, 9, 0)), false);
  assert.equal(needsReminder(emptyDay('2026-12-20'), new Date(2026, 11, 20, 9, 0)), false); // domingo
});
