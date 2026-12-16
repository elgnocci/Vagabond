import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCapture, applyClassification, complete, archive, snooze, isActive } from '../js/core/items.js';

const now = new Date(2026, 11, 16, 10, 0);
const piece = (o = {}) => ({ type: 'tarea', title: 'Llamar a Rodrigo', summary: 'Por el presupuesto', tags: ['trabajo'], area: 'Trabajo', project: null, due: null, time: null, importance: 'normal', repeat: null, confidence: 0.9, ...o });

test('newCapture guarda el original y queda pendiente', () => {
  const c = newCapture({ kind: 'texto', text: 'llamar a rodrigo' }, now);
  assert.equal(c.status, 'pendiente');
  assert.equal(c.original.text, 'llamar a rodrigo');
  assert.equal(typeof c.id, 'string');
});

test('una pieza clasifica el mismo ítem y deja el original intacto', () => {
  const c = newCapture({ kind: 'texto', text: 'llamar a rodrigo' }, now);
  const out = applyClassification(c, { pieces: [piece()] });
  assert.equal(out.length, 1);
  assert.equal(out[0].id, c.id);
  assert.equal(out[0].status, 'clasificado');
  assert.equal(out[0].original.text, 'llamar a rodrigo');
  assert.equal(out[0].title, 'Llamar a Rodrigo');
});

test('un dictado con tres piezas crea tres ítems hijos y una nota de respaldo', () => {
  const c = newCapture({ kind: 'voz', text: 'largo' }, now);
  const out = applyClassification(c, { pieces: [piece(), piece({ type: 'idea' }), piece({ type: 'evento', due: '2026-12-18', time: '10:00' })] });
  assert.equal(out.length, 4);
  assert.equal(out[0].type, 'nota');
  assert.equal(out.filter((x) => x.parentId === c.id).length, 3);
});

test('poca confianza va a Revisar', () => {
  const c = newCapture({ kind: 'texto', text: 'x' }, now);
  assert.equal(applyClassification(c, { pieces: [piece({ confidence: 0.4 })] })[0].status, 'revisar');
});

test('tipo desconocido pasa a nota y Revisar', () => {
  const c = newCapture({ kind: 'texto', text: 'x' }, now);
  const [i] = applyClassification(c, { pieces: [piece({ type: 'xyz' })] });
  assert.equal(i.type, 'nota');
  assert.equal(i.status, 'revisar');
});

test('fecha no ISO se descarta y va a Revisar', () => {
  const c = newCapture({ kind: 'texto', text: 'x' }, now);
  const [i] = applyClassification(c, { pieces: [piece({ due: 'mañana' })] });
  assert.equal(i.due, null);
  assert.equal(i.status, 'revisar');
});

test('fecha de la IA queda marcada como automática', () => {
  const c = newCapture({ kind: 'texto', text: 'x' }, now);
  const [i] = applyClassification(c, { pieces: [piece({ due: '2026-12-18' })] });
  assert.equal(i.due, '2026-12-18');
  assert.equal(i.dueSource, 'auto');
});

test('completar un ítem semanal mueve el vencimiento y no lo cierra', () => {
  const c = { ...newCapture({ kind: 'texto', text: 'x' }, now), due: '2026-12-16', repeat: { every: 'semana' } };
  const done = complete(c, now);
  assert.equal(done.due, '2026-12-23');
  assert.equal(done.doneAt, null);
  assert.equal(isActive(done), true);
});

test('completar un ítem sin repetición lo cierra', () => {
  const c = newCapture({ kind: 'texto', text: 'x' }, now);
  assert.equal(isActive(complete(c, now)), false);
});

test('archivar no borra y deja de estar activo', () => {
  const c = newCapture({ kind: 'texto', text: 'x' }, now);
  const a = archive(c, now);
  assert.ok(a.archivedAt);
  assert.equal(a.original.text, 'x');
  assert.equal(isActive(a), false);
});

test('posponer guarda fecha y hora', () => {
  const c = newCapture({ kind: 'texto', text: 'x' }, now);
  const s = snooze(c, { date: '2026-12-17', time: null });
  assert.deepEqual(s.snoozedUntil, { date: '2026-12-17', time: null });
});

test('doneToday cuenta lo hecho hoy, también repeticiones', async () => {
  const { doneToday } = await import('../js/core/items.js');
  const now = new Date(2026, 11, 16, 20, 0);
  const a = complete(newCapture({ kind: 'texto', text: 'a' }, now), now);
  const r = complete({ ...newCapture({ kind: 'texto', text: 'r' }, now), due: '2026-12-16', repeat: { every: 'dia' } }, now);
  const old = { ...newCapture({ kind: 'texto', text: 'o' }, now), doneAt: new Date(2026, 11, 15, 10).toISOString() };
  assert.equal(r.due, '2026-12-17');
  assert.equal(doneToday([a, r, old], now), 2);
});
