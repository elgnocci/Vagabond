import { test } from 'node:test';
import assert from 'node:assert/strict';
import { momentOfDay, isWorkTime, isWeekend, todayLocal, daysBetween } from '../js/core/time.js';

test('momentOfDay en un día laboral', () => {
  assert.equal(momentOfDay(new Date(2026, 11, 16, 8, 0)), 'manana');
  assert.equal(momentOfDay(new Date(2026, 11, 16, 10, 0)), 'tarde');
  assert.equal(momentOfDay(new Date(2026, 11, 16, 19, 0)), 'noche');
  assert.equal(momentOfDay(new Date(2026, 11, 16, 2, 0)), 'noche');
});

test('momentOfDay sábado 11:00', () => {
  const d = new Date(2026, 11, 19, 11, 0);
  assert.equal(momentOfDay(d), 'tarde');
  assert.equal(isWorkTime(d), false);
  assert.equal(isWeekend(d), true);
});

test('isWorkTime martes 10:00', () => {
  assert.equal(isWorkTime(new Date(2026, 11, 15, 10, 0)), true);
  assert.equal(isWorkTime(new Date(2026, 11, 15, 18, 0)), false);
});

test('todayLocal a las 23:30', () => {
  assert.equal(todayLocal(new Date(2026, 11, 16, 23, 30)), '2026-12-16');
  assert.equal(todayLocal(new Date(2026, 0, 5, 0, 10)), '2026-01-05');
});

test('daysBetween', () => {
  assert.equal(daysBetween('2026-12-13', '2026-12-16'), 3);
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
  assert.equal(daysBetween('2026-12-16', '2026-12-13'), -3);
});
