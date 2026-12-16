import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LIMIT, recordCall, usageLevel, tierFor } from '../js/core/usage.js';

test('niveles de uso', () => {
  assert.equal(DEFAULT_LIMIT, 400);
  assert.equal(usageLevel({ month: '2026-12', calls: 319 }, 400), 'normal');
  assert.equal(usageLevel({ month: '2026-12', calls: 320 }, 400), 'aviso');
  assert.equal(usageLevel({ month: '2026-12', calls: 400 }, 400), 'ahorro');
  assert.equal(usageLevel(null), 'normal');
});

test('recordCall suma y reinicia al cambiar de mes', () => {
  const dic = new Date(2026, 11, 31, 23, 0);
  assert.deepEqual(recordCall(null, dic), { month: '2026-12', calls: 1 });
  assert.deepEqual(recordCall({ month: '2026-12', calls: 5 }, dic), { month: '2026-12', calls: 6 });
  assert.deepEqual(recordCall({ month: '2026-12', calls: 399 }, new Date(2027, 0, 1, 0, 5)), { month: '2027-01', calls: 1 });
});

test('usageLevel de un mes pasado cuenta como normal', () => {
  assert.equal(usageLevel({ month: '2026-11', calls: 999 }, 400, new Date(2026, 11, 1)), 'normal');
});

test('tierFor', () => {
  assert.equal(tierFor('clasificar', 'normal'), 'quick');
  assert.equal(tierFor('tablero', 'normal'), 'default');
  assert.equal(tierFor('entrevista', 'aviso'), 'default');
  assert.equal(tierFor('tablero', 'ahorro'), 'quick');
});
