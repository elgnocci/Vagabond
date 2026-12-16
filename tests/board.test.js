import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectBoardInputs, fallbackBoard, validateAiBoard, shouldRebuild, dueAlerts } from '../js/core/board.js';

let n = 0;
const item = (o = {}) => ({
  id: `i${++n}`, createdAt: new Date(2026, 11, 1).toISOString(), status: 'clasificado', type: 'tarea', title: `Tarea ${n}`,
  area: null, project: null, due: null, time: null, importance: 'normal', repeat: null,
  doneAt: null, archivedAt: null, snoozedUntil: null, pinned: false, original: { kind: 'texto', text: '' }, ...o,
});
const inputs = (items, now, extra = {}) => collectBoardInputs({ items, containers: [], now, pinnedIds: [], ...extra });

test('de noche con 2 vencidos: tarjeta de recordatorios con ambos', () => {
  const now = new Date(2026, 11, 16, 20, 0);
  const a = item({ due: '2026-12-14' }), b = item({ due: '2026-12-15' });
  const board = fallbackBoard(inputs([a, b], now));
  const rec = board.cards.find((c) => c.kind === 'recordatorios');
  assert.ok(rec);
  assert.deepEqual([...rec.itemIds].sort(), [a.id, b.id].sort());
  assert.match(rec.why, /venc/i);
});

test('con 5 tareas, Lo principal tiene 3', () => {
  const now = new Date(2026, 11, 16, 8, 0);
  const items = [1, 2, 3, 4, 5].map(() => item());
  const board = fallbackBoard(inputs(items, now));
  const p = board.cards.find((c) => c.kind === 'principal');
  assert.equal(p.itemIds.length, 3);
  assert.equal(board.cards.length <= 7, true);
});

test('lo vencido va primero en Lo principal', () => {
  const now = new Date(2026, 11, 16, 8, 0);
  const late = item({ due: '2026-12-10' });
  const board = fallbackBoard(inputs([item(), item(), item(), late], now));
  assert.equal(board.cards.find((c) => c.kind === 'principal').itemIds[0], late.id);
});

test('en horario laboral el trabajo pasa adelante; de noche, lo personal', () => {
  const work = item({ area: 'Trabajo' }), home = item({ area: 'Casa' });
  const tarde = fallbackBoard(inputs([home, work], new Date(2026, 11, 16, 10, 0)));
  assert.equal(tarde.cards.find((c) => c.kind === 'principal').itemIds[0], work.id);
  const noche = fallbackBoard(inputs([work, home], new Date(2026, 11, 16, 20, 0)));
  assert.equal(noche.cards.find((c) => c.kind === 'principal').itemIds[0], home.id);
});

test('día tranquilo: tarjeta tranquilo y como mucho 3 tarjetas', () => {
  const board = fallbackBoard(inputs([], new Date(2026, 11, 16, 8, 0)));
  assert.ok(board.cards.some((c) => c.kind === 'tranquilo'));
  assert.equal(board.cards.length <= 3, true);
});

test('Revisar no aparece en horario laboral, sí en la mañana', () => {
  const r = item({ status: 'revisar' });
  const tarde = fallbackBoard(inputs([r, item()], new Date(2026, 11, 16, 10, 0)));
  assert.equal(tarde.cards.some((c) => c.kind === 'revisar'), false);
  const manana = fallbackBoard(inputs([r, item()], new Date(2026, 11, 16, 8, 0)));
  assert.equal(manana.cards.filter((c) => c.kind === 'revisar').length, 1);
});

test('validateAiBoard descarta ids inexistentes y recorta a 3', () => {
  const now = new Date(2026, 11, 16, 8, 0);
  const items = [item(), item(), item(), item()];
  const inp = inputs(items, now);
  const ai = { greeting: 'Buenos días.', cards: [{ kind: 'principal', itemIds: ['falso', ...items.map((i) => i.id)], why: 'x' }] };
  const board = validateAiBoard(ai, inp);
  const p = board.cards.find((c) => c.kind === 'principal');
  assert.equal(p.itemIds.includes('falso'), false);
  assert.equal(p.itemIds.length, 3);
  assert.equal(board.greeting, 'Buenos días.');
});

test('validateAiBoard con basura devuelve null', () => {
  const inp = inputs([item()], new Date(2026, 11, 16, 8, 0));
  assert.equal(validateAiBoard({ nada: true }, inp), null);
  assert.equal(validateAiBoard(null, inp), null);
});

test('validateAiBoard no deja Revisar en la tarde laboral', () => {
  const r = item({ status: 'revisar' });
  const inp = inputs([r, item()], new Date(2026, 11, 16, 10, 0));
  const board = validateAiBoard({ greeting: 'Hola', cards: [{ kind: 'revisar', itemIds: [r.id], why: 'x' }] }, inp);
  assert.equal(board.cards.some((c) => c.kind === 'revisar'), false);
});

test('shouldRebuild', () => {
  const s = (d) => d.toISOString();
  const b = { moment: 'manana', day: '2026-12-16', builtAt: s(new Date(2026, 11, 16, 8, 0)) };
  assert.equal(shouldRebuild(b, { now: new Date(2026, 11, 16, 8, 30), lastEventAt: null }), false);
  assert.equal(shouldRebuild(b, { now: new Date(2026, 11, 16, 9, 0), lastEventAt: null }), true);
  assert.equal(shouldRebuild(b, { now: new Date(2026, 11, 16, 8, 30), lastEventAt: s(new Date(2026, 11, 16, 8, 20)) }), true);
  assert.equal(shouldRebuild(null, { now: new Date(), lastEventAt: null }), true);
});

test('dueAlerts', () => {
  const now = new Date(2026, 11, 16, 15, 0);
  const a = item({ due: '2026-12-16', time: '14:59' });
  const b = item({ due: '2026-12-16', time: '14:00', snoozedUntil: { date: '2026-12-17', time: null } });
  const c = item({ due: '2026-12-16', time: '16:00' });
  assert.deepEqual(dueAlerts([a, b, c], now).map((i) => i.id), [a.id]);
});

test('agendaGroups: vencido, hoy ordenado por hora, 7 días y sin fecha', async () => {
  const { agendaGroups } = await import('../js/core/agenda.js');
  const now = new Date(2026, 11, 16, 9, 0);
  const late = item({ due: '2026-12-15' });
  const t2 = item({ due: '2026-12-16', time: '15:00' });
  const t1 = item({ due: '2026-12-16', time: '09:30', type: 'evento' });
  const far = item({ due: '2026-12-30' });
  const nodate = item();
  const note = item({ type: 'nota' });
  const backup = item({ type: 'nota', title: 'Dictado original' });
  const child = item({ parentId: backup.id, due: '2026-12-17' });
  const pend = item({ status: 'pendiente' });
  const { groups, undated, notes } = agendaGroups([late, t2, t1, far, nodate, note, backup, child, pend], now);
  assert.deepEqual(groups.map((g) => g.label), ['Vencido', 'Hoy', 'Mañana']);
  assert.deepEqual(groups[1].items.map((i) => i.id), [t1.id, t2.id]);
  assert.deepEqual(undated.map((i) => i.id), [nodate.id]);
  assert.deepEqual(notes.map((i) => i.id), [note.id]);
});

test('validateAiBoard completa con el proyecto aunque no tenga ítems propios', () => {
  const now = new Date(2026, 11, 16, 8, 0);
  const t = item();
  const inp = collectBoardInputs({ items: [t], containers: [{ id: 'p1', kind: 'proyecto', name: 'Huerto', nextStep: 'Comprar tierra' }], now, pinnedIds: [] });
  const board = validateAiBoard({ greeting: 'Hola', cards: [] }, inp);
  assert.deepEqual(board.cards.map((c) => c.kind), ['principal', 'proyecto']);
});

test('lo pospuesto para otro día no compite por Lo principal', () => {
  const now = new Date(2026, 11, 16, 8, 0);
  const a = item({ snoozedUntil: { date: '2026-12-17', time: null } });
  const b = item({ snoozedUntil: { date: '2026-12-16', time: '18:00' } });
  const inp = collectBoardInputs({ items: [a, b], containers: [], now, pinnedIds: [] });
  assert.deepEqual(inp.candidates.map((i) => i.id), [b.id]);
});

test('validateAiBoard usa títulos fijos y quita tranquilo si hay tareas', () => {
  const now = new Date(2026, 11, 16, 15, 0);
  const t = item({ title: 'Comprar regalo' });
  const inp = collectBoardInputs({ items: [t], containers: [], now, pinnedIds: [] });
  const board = validateAiBoard({ greeting: 'Hola', cards: [
    { kind: 'principal', title: 'Lo más a mano', itemIds: [t.id], why: 'x' },
    { kind: 'tranquilo', title: 'Agenda despejada', itemIds: [], why: 'y' },
  ] }, inp);
  assert.deepEqual(board.cards.map((c) => [c.kind, c.title]), [['principal', 'Lo principal']]);
});
