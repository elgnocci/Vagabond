import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyInterview, parseForm, ANDY_AREA } from '../js/core/interview.js';

const now = new Date(2026, 11, 16, 9, 0);

test('applyInterview crea áreas, área Andy, proyectos, horario y capturas', () => {
  const out = applyInterview({
    areas: ['Casa', 'Trabajo', 'casa '],
    projects: [{ name: 'Huerto', nextStep: 'Comprar tierra' }],
    schedule: { wake: '06:30' },
    pending: ['Pagar luz', ' '],
  }, { now });
  assert.deepEqual(out.containers.map((c) => `${c.kind}:${c.name}`), ['area:Casa', 'area:Trabajo', `area:${ANDY_AREA}`, 'proyecto:Huerto']);
  assert.equal(out.containers[3].nextStep, 'Comprar tierra');
  assert.ok(out.containers.every((c) => /^[A-Za-z0-9_-]+$/.test(c.id)));
  assert.equal(out.schedule.wake, '06:30');
  assert.equal(out.schedule.workEnd, '18:00');
  assert.deepEqual(out.captures.map((c) => c.original.text), ['Pagar luz']);
  assert.equal(out.captures[0].status, 'pendiente');
});

test('applyInterview no repite contenedores que ya existen', () => {
  const out = applyInterview({ areas: ['Casa'] }, { now, existing: [{ kind: 'area', name: 'casa' }, { kind: 'area', name: 'Andy' }] });
  assert.equal(out.containers.length, 0);
});

test('parseForm', () => {
  const x = parseForm({ wake: '07:15', workStart: '', workEnd: '18:30', sleep: '23:00', workDays: [5, 1], areas: 'Casa, Salud', projects: 'Huerto: comprar tierra\nMudanza', pending: 'Pagar luz; Llamar al dentista' });
  assert.deepEqual(x.schedule, { wake: '07:15', workEnd: '18:30', sleep: '23:00', workDays: [1, 5] });
  assert.deepEqual(x.areas, ['Casa', 'Salud']);
  assert.deepEqual(x.projects, [{ name: 'Huerto', nextStep: 'comprar tierra' }, { name: 'Mudanza', nextStep: null }]);
  assert.deepEqual(x.pending, ['Pagar luz', 'Llamar al dentista']);
});
