// Tablero: qué mira Andy, el armado de respaldo sin IA y la validación de lo que propone la IA.
import { DEFAULT_SCHEDULE, momentOfDay, isWorkTime, todayLocal, daysBetween, hhmmOf, minutesOf } from './time.js';
import { isActive, effectiveDue } from './items.js';

export const KINDS = ['principal', 'recordatorios', 'proyecto', 'revisar', 'agenda', 'tranquilo'];
export const MAX_CARDS = 7;
export const MIN_CARDS = 5;
export const PRINCIPAL_MAX = 3;
const LOOKAHEAD_DAYS = 3; // lo fechado más allá de esto no compite por «Lo principal»
const WORK_AREA = 'Trabajo';

const TITLES = {
  principal: 'Lo principal',
  recordatorios: 'Recordatorios',
  proyecto: 'Proyecto',
  revisar: 'Por revisar',
  agenda: 'Hoy en la agenda',
  tranquilo: 'Día tranquilo',
};

const GREETINGS = { manana: 'Buenos días.', tarde: 'Buenas tardes.', noche: 'Buenas noches.' };

const isWork = (i) => i.area === WORK_AREA;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Pospuesto para otro día: no compite hasta que llegue su fecha.
export function snoozedAway(item, today) {
  return Boolean(item.snoozedUntil?.date && item.snoozedUntil.date > today);
}

export function collectBoardInputs({ items, containers = [], now, schedule = DEFAULT_SCHEDULE, pinnedIds = [] }) {
  const today = todayLocal(now);
  const moment = momentOfDay(now, schedule);
  const workTime = isWorkTime(now, schedule);
  const active = items.filter(isActive);
  const pinSet = new Set(pinnedIds);
  const daysTo = (i) => (effectiveDue(i) ? daysBetween(today, effectiveDue(i)) : null);

  const actionable = active.filter((i) => i.status === 'clasificado' && (i.type === 'tarea' || i.type === 'recordatorio'));
  const overdue = actionable.filter((i) => daysTo(i) !== null && daysTo(i) < 0);
  const todayItems = actionable.filter((i) => daysTo(i) === 0);
  const events = active
    .filter((i) => i.status === 'clasificado' && i.type === 'evento' && daysTo(i) === 0)
    .sort((a, b) => (a.time ?? '99:99').localeCompare(b.time ?? '99:99'));
  const revisar = active.filter((i) => i.status === 'revisar');
  const pinned = active.filter((i) => i.pinned || pinSet.has(i.id));

  const candidates = actionable
    .filter((i) => !snoozedAway(i, today))
    .filter((i) => daysTo(i) === null || daysTo(i) <= LOOKAHEAD_DAYS)
    .sort(rankWith({ pinSet, daysTo, workTime }));

  const projects = containers
    .filter((c) => c.kind === 'proyecto' && !c.archivedAt)
    .map((c) => {
      const own = actionable.filter((i) => i.project === c.name);
      return { id: c.id, name: c.name, nextStep: c.nextStep ?? own[0]?.title ?? null, itemIds: own.map((i) => i.id) };
    })
    .filter((p) => p.nextStep);

  return {
    moment, workTime, day: today, nowIso: now.toISOString(),
    overdue, today: todayItems, events, revisar, projects, candidates, pinned,
    activeIds: active.map((i) => i.id),
  };
}

// Orden: fijados > vencidos > hoy > importancia > encaja con el horario > antigüedad.
function rankWith({ pinSet, daysTo, workTime }) {
  const key = (i) => {
    const d = daysTo(i);
    return [
      i.pinned || pinSet.has(i.id) ? 0 : 1,
      d !== null && d < 0 ? 0 : 1,
      d === 0 ? 0 : 1,
      i.importance === 'importante' ? 0 : 1,
      isWork(i) === workTime ? 0 : 1,
    ];
  };
  return (a, b) => {
    const ka = key(a), kb = key(b);
    for (let n = 0; n < ka.length; n++) if (ka[n] !== kb[n]) return ka[n] - kb[n];
    return String(a.createdAt).localeCompare(String(b.createdAt));
  };
}

function card(kind, itemIds, why, title = TITLES[kind]) {
  return { kind, itemIds, title, why };
}

export function fallbackBoard(inputs) {
  const { moment, workTime, overdue, events, revisar, projects, candidates } = inputs;
  const cards = [];
  const used = new Set();
  const take = (list) => list.filter((i) => !used.has(i.id)).map((i) => { used.add(i.id); return i.id; });

  // De noche lo vencido se revisa aparte: mañana, otro día o ya no importa.
  let nightOverdue = [];
  if (moment === 'noche' && overdue.length) {
    nightOverdue = take(overdue);
  }

  const principal = take(candidates.filter((i) => !used.has(i.id)).slice(0, PRINCIPAL_MAX));
  if (principal.length) {
    const lateInTop = principal.filter((id) => overdue.some((o) => o.id === id)).length;
    const why = lateInTop
      ? `Primero ${plural(lateInTop, 'pendiente vencido', 'pendientes vencidos')}; luego lo de hoy.`
      : workTime ? 'Lo más urgente de la jornada.' : 'Lo que más conviene mover ahora.';
    cards.push(card('principal', principal, why));
  }

  if (nightOverdue.length) {
    cards.push(card('recordatorios', nightOverdue,
      `${plural(nightOverdue.length, 'pendiente vencido', 'pendientes vencidos')}: ¿mañana, otro día o ya no importa?`));
  } else {
    const lateRest = take(overdue);
    const reminders = take(inputs.today.filter((i) => i.type === 'recordatorio'));
    const ids = [...lateRest, ...reminders];
    if (ids.length) {
      const why = lateRest.length
        ? `${plural(lateRest.length, 'vencido', 'vencidos')} que siguen esperando.`
        : 'Para tener presente hoy.';
      cards.push(card('recordatorios', ids, why));
    }
  }

  if (events.length) {
    cards.push(card('agenda', events.map((i) => i.id), `${plural(events.length, 'cosa agendada', 'cosas agendadas')} para hoy.`));
  }

  const project = projects.find((p) => !workTime || p.itemIds.length) ?? projects[0];
  if (project) {
    cards.push(card('proyecto', project.itemIds.filter((id) => !used.has(id)).slice(0, PRINCIPAL_MAX),
      `Siguiente paso: ${project.nextStep}`.slice(0, 140), project.name));
  }

  if (revisar.length && !workTime) {
    cards.push(card('revisar', revisar.map((i) => i.id), `${plural(revisar.length, 'captura', 'capturas')} en que no estoy seguro.`));
  }

  const busy = principal.length || overdue.length || events.length;
  if (!busy) cards.unshift(card('tranquilo', [], 'Nada urgente por hoy. Buen momento para respirar.'));

  return {
    moment, day: inputs.day, builtAt: inputs.nowIso,
    greeting: GREETINGS[moment],
    cards: cards.slice(0, MAX_CARDS),
  };
}

export function validateAiBoard(ai, inputs) {
  if (!ai || typeof ai !== 'object' || !Array.isArray(ai.cards)) return null;
  const known = new Set(inputs.activeIds);
  const used = new Set();
  const seenKinds = new Set();
  const cards = [];

  for (const raw of ai.cards) {
    if (!raw || !KINDS.includes(raw.kind)) continue;
    if (raw.kind === 'revisar' && inputs.workTime) continue;
    if (raw.kind !== 'proyecto' && seenKinds.has(raw.kind)) continue;
    let ids = (Array.isArray(raw.itemIds) ? raw.itemIds : [])
      .map(String)
      .filter((id) => known.has(id) && !used.has(id));
    if (raw.kind === 'principal') ids = ids.slice(0, PRINCIPAL_MAX);
    if (!ids.length && raw.kind !== 'tranquilo') continue;
    ids.forEach((id) => used.add(id));
    seenKinds.add(raw.kind);
    // Títulos fijos: la IA solo nombra proyectos (y debe ser uno real).
    const project = raw.kind === 'proyecto' ? inputs.projects.find((p) => p.name === raw.title || p.itemIds.some((id) => ids.includes(id))) : null;
    if (raw.kind === 'proyecto' && !project) { ids.forEach((id) => used.delete(id)); seenKinds.delete('proyecto'); continue; }
    const title = project ? project.name : TITLES[raw.kind];
    const why = typeof raw.why === 'string' ? raw.why.trim().slice(0, 140) : '';
    cards.push(card(raw.kind, ids, why, title));
    if (cards.length >= MAX_CARDS) break;
  }
  // Si la IA quedó corta, se completa con el armado de respaldo (sin repetir tipos ni ítems).
  const fallback = fallbackBoard(inputs);
  for (const fb of fallback.cards) {
    if (cards.length >= MIN_CARDS) break;
    if (fb.kind !== 'proyecto' && seenKinds.has(fb.kind)) continue;
    if (fb.kind === 'tranquilo') continue;
    const ids = fb.itemIds.filter((id) => !used.has(id));
    if (!ids.length && fb.kind !== 'proyecto') continue; // un proyecto se muestra por su siguiente paso
    ids.forEach((id) => used.add(id));
    seenKinds.add(fb.kind);
    cards.push({ ...fb, itemIds: ids });
  }
  if (!cards.length) cards.push(...fallback.cards); // la IA no dejó nada usable: queda el respaldo con su saludo
  // «Día tranquilo» solo si de verdad no hay nada que hacer.
  if (cards.some((c) => c.kind !== 'tranquilo' && c.kind !== 'proyecto' && c.itemIds.length)) {
    const i = cards.findIndex((c) => c.kind === 'tranquilo');
    if (i >= 0) cards.splice(i, 1);
  }

  const greeting = typeof ai.greeting === 'string' && ai.greeting.trim() ? ai.greeting.trim().slice(0, 140) : fallback.greeting;
  const message = typeof ai.message === 'string' ? ai.message.trim().slice(0, 300) : '';
  return { moment: inputs.moment, day: inputs.day, builtAt: inputs.nowIso, greeting, cards, ...(message ? { message } : {}) };
}

export function shouldRebuild(board, { now, schedule = DEFAULT_SCHEDULE, lastEventAt = null }) {
  if (!board) return true;
  if (board.day !== todayLocal(now)) return true;
  if (board.moment !== momentOfDay(now, schedule)) return true;
  return Boolean(lastEventAt && lastEventAt > board.builtAt);
}

// Avisos puntuales: con hora hoy, ya llegada, sin hacer. Si está pospuesto, manda la hora de posponer.
export function dueAlerts(items, now) {
  const today = todayLocal(now);
  const nowMin = minutesOf(hhmmOf(now));
  return items.filter((i) => {
    if (!isActive(i)) return false;
    const at = i.snoozedUntil ?? { date: i.due, time: i.time };
    return at.date === today && Boolean(at.time) && minutesOf(at.time) <= nowMin;
  });
}
