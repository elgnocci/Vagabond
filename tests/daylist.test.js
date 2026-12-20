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

// ---------- Lista de mañana y recordatorios opcionales ----------
import { addToNext, removeFromNext, moveInNext, nextEntries, inNext, canPlanTomorrow, needsNightReminder } from '../js/core/daylist.js';

test('mañana: lo planeado entra primero y lo pendiente se suma después, sin repetir', () => {
  let l = add(emptyDay('2026-12-21'), 'a', 'b');
  l = markDayDone(l, 'a');
  l = addToNext(l, 'x').list;
  l = addToNext(l, 'b').list; // pendiente de hoy que también eligió para mañana
  l = addToNext(l, 'y').list;
  l = moveInNext(l, 'y', -1);
  assert.deepEqual(nextEntries(l).map((e) => e.id), ['x', 'y', 'b']);
  assert.ok(inNext(l, 'x'));
  const items = ['a', 'b', 'x', 'y'].map((id) => item(id, id === 'a' ? { doneAt: '2026-12-21T12:00:00' } : {}));
  const r = rollDay(l, items, '2026-12-22');
  assert.deepEqual(r.entries.map((e) => [e.id, e.carried]), [['x', false], ['y', false], ['b', false]]);
  assert.equal(r.next, null);
  assert.deepEqual(r.history['2026-12-21'], { done: 1, size: 2 });
});

test('mañana: hasta 5 planeadas; con lo pendiente puede pasar de 5 y pide quitar', () => {
  let l = add(emptyDay('2026-12-21'), 'p1', 'p2');
  for (const id of ['a', 'b', 'c', 'd', 'e']) l = addToNext(l, id).list;
  assert.equal(addToNext(l, 'f').ok, false);
  l = removeFromNext(l, 'e');
  assert.equal(nextEntries(l).length, 4);
  const items = ['p1', 'p2', 'a', 'b', 'c', 'd'].map((id) => item(id));
  const r = rollDay(l, items, '2026-12-22');
  assert.deepEqual(r.entries.map((e) => e.id), ['a', 'b', 'c', 'd', 'p1', 'p2']);
  assert.ok(isOverfull(r));
});

test('mañana: un plan de un día que pasó se trata como pendiente; lo hecho o archivado no entra', () => {
  let l = addToNext(emptyDay('2026-12-21'), 'x').list;
  l = addToNext(l, 'z').list;
  const r = rollDay(l, [item('x'), item('z', { archivedAt: '2026-12-21T20:00:00' })], '2026-12-24');
  assert.deepEqual(r.entries.map((e) => [e.id, e.carried]), [['x', true]]);
});

test('se planea mañana desde las 18:00', () => {
  assert.equal(canPlanTomorrow(new Date(2026, 11, 21, 17, 59)), false);
  assert.equal(canPlanTomorrow(new Date(2026, 11, 21, 18, 0)), true);
});

test('recordatorios: el de la noche sale si mañana es hábil y no hay plan; ambos se pueden apagar', () => {
  const l = emptyDay('2026-12-21'); // lunes
  const night = new Date(2026, 11, 21, 21, 5);
  assert.equal(needsNightReminder(l, new Date(2026, 11, 21, 20, 59)), false);
  assert.equal(needsNightReminder(l, night), true);
  assert.equal(needsNightReminder(addToNext(l, 'x').list, night), false);
  assert.equal(needsNightReminder({ ...l, nightRemindedDay: '2026-12-21' }, night), false);
  assert.equal(needsNightReminder(l, night, undefined, { morning: true, night: false }), false);
  const fri = emptyDay('2026-12-25'); // viernes: mañana sábado, no se avisa
  assert.equal(needsNightReminder(fri, new Date(2026, 11, 25, 21, 30)), false);
  const morning = new Date(2026, 11, 21, 8, 10);
  assert.equal(needsReminder(l, morning), true);
  assert.equal(needsReminder(l, morning, undefined, { morning: false, night: true }), false);
});
