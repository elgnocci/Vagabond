import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextDue, snoozeTargets } from '../js/core/recurrence.js';

test('semanal avanza desde el vencimiento, no desde cuándo se hizo', () => {
  assert.equal(nextDue({ due: '2026-12-16', repeat: { every: 'semana' } }, '2026-12-18'), '2026-12-23');
});

test('diario y anual', () => {
  assert.equal(nextDue({ due: '2026-12-16', repeat: { every: 'dia' } }, '2026-12-16'), '2026-12-17');
  assert.equal(nextDue({ due: '2026-12-16', repeat: { every: 'anio' } }, '2026-12-16'), '2027-12-16');
});

test('semanal muy atrasado salta al próximo futuro', () => {
  assert.equal(nextDue({ due: '2026-12-01', repeat: { every: 'semana' } }, '2026-12-16'), '2026-12-22');
});

test('mensual ajusta al último día del mes', () => {
  assert.equal(nextDue({ due: '2027-01-31', repeat: { every: 'mes' } }, '2027-01-31'), '2027-02-28');
});

test('X días después de completarlo', () => {
  assert.equal(nextDue({ due: '2026-12-10', repeat: { afterDays: 30 } }, '2026-12-16'), '2027-01-15');
});

test('sin repetición devuelve null', () => {
  assert.equal(nextDue({ due: '2026-12-16', repeat: null }, '2026-12-16'), null);
});

test('snoozeTargets martes 10:00', () => {
  const t = snoozeTargets(new Date(2026, 11, 15, 10, 0));
  assert.deepEqual(t.map((x) => x.key), ['esta_tarde', 'manana', 'finde', 'proxima_semana']);
  const by = Object.fromEntries(t.map((x) => [x.key, x]));
  assert.equal(by.esta_tarde.date, '2026-12-15');
  assert.equal(by.esta_tarde.time, '18:00');
  assert.equal(by.manana.date, '2026-12-16');
  assert.equal(by.finde.date, '2026-12-19');
  assert.equal(by.proxima_semana.date, '2026-12-21');
});

test('snoozeTargets sábado apunta al finde siguiente', () => {
  const t = snoozeTargets(new Date(2026, 11, 19, 10, 0));
  assert.equal(t.find((x) => x.key === 'finde').date, '2026-12-26');
});

test('snoozeTargets martes 20:00 no ofrece esta tarde', () => {
  const t = snoozeTargets(new Date(2026, 11, 15, 20, 0));
  assert.equal(t.some((x) => x.key === 'esta_tarde'), false);
});
