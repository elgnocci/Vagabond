// Correcciones que enseñan a Andy, biblioteca, «Resurge», sugerencias de orden y cierre de la semana.
import { addDays, todayLocal, daysBetween, parseLocalDate } from './time.js';
import { isActive } from './items.js';
import { tokens } from './search.js';

// ---------- correcciones ----------

export const MAX_EXAMPLES = 20;

// Qué corrigió el usuario respecto de lo que Andy decidió. null si no cambió tipo, área ni fecha.
export function correctionOf(before, after) {
  const changed = ['type', 'area', 'due'].filter((k) => (before[k] ?? null) !== (after[k] ?? null));
  if (!changed.length) return null;
  const texto = (before.original?.text || before.title || '').slice(0, 200);
  if (!texto) return null;
  return {
    texto,
    andy: { tipo: before.type, area: before.area ?? null, fecha: before.due ?? null },
    correcto: { tipo: after.type, area: after.area ?? null, fecha: after.due ?? null },
  };
}

export function addExample(examples = [], ex) {
  if (!ex) return examples;
  return [...examples.filter((e) => e.texto !== ex.texto), ex].slice(-MAX_EXAMPLES);
}

// ---------- biblioteca ----------

const byNewest = (a, b) => String(b.createdAt).localeCompare(String(a.createdAt));
const shown = (i) => i.status !== 'pendiente' && i.title !== 'Dictado original';

export function libraryGroups(items, containers = []) {
  const active = items.filter((i) => isActive(i) && shown(i)).sort(byNewest);
  const liveC = containers.filter((c) => !c.archivedAt);
  const areaNames = [...new Set([...liveC.filter((c) => c.kind === 'area').map((c) => c.name), ...active.map((i) => i.area).filter(Boolean)])];
  const areas = areaNames.map((name) => ({ name, items: active.filter((i) => i.area === name) })).sort((a, b) => a.name.localeCompare(b.name));
  const projects = liveC.filter((c) => c.kind === 'proyecto')
    .map((c) => ({ name: c.name, nextStep: c.nextStep ?? null, items: active.filter((i) => i.project === c.name) }));
  return {
    starred: active.filter((i) => i.starred),
    areas,
    projects,
    ideas: active.filter((i) => i.type === 'idea'),
    notes: active.filter((i) => i.type === 'nota'),
    archived: items.filter((i) => i.archivedAt && shown(i)).sort((a, b) => String(b.archivedAt).localeCompare(String(a.archivedAt))).slice(0, 50),
  };
}

// ---------- Resurge ----------

const RESURFACE_GAP = 7; // días antes de volver a mostrar la misma

// Una destacada por día; la de hoy se mantiene. seen: {id: 'YYYY-MM-DD'} última vez mostrada.
export function pickResurface(items, today, seen = {}) {
  const starred = items.filter((i) => i.starred && !i.archivedAt && shown(i));
  const todays = starred.find((i) => seen[i.id] === today);
  if (todays) return todays;
  const free = starred.filter((i) => !seen[i.id] || daysBetween(seen[i.id], today) >= RESURFACE_GAP);
  free.sort((a, b) => String(seen[a.id] ?? '').localeCompare(String(seen[b.id] ?? '')) || String(a.createdAt).localeCompare(String(b.createdAt)));
  return free[0] ?? null;
}

export function markSeen(seen = {}, id, today) {
  const next = { ...seen, [id]: today };
  const cutoff = addDays(today, -60);
  for (const k of Object.keys(next)) if (next[k] < cutoff) delete next[k];
  return next;
}

// ---------- sugerencias ----------

export const STALE_DAYS = 21;

const tokenSet = (i) => new Set(tokens(i.title).map((w) => w.slice(0, 5)));

function similar(a, b) {
  const x = tokenSet(a), y = tokenSet(b);
  if (x.size < 2 || y.size < 2) return false;
  const common = [...x].filter((w) => y.has(w)).length;
  return common / new Set([...x, ...y]).size >= 0.75;
}

// Lo repetido: mismo tipo, títulos casi iguales. Lo olvidado: tareas sin fecha que nadie tocó en 3 semanas.
// Ideas y notas nunca se sugieren para archivar.
export function nextSuggestion(items, now, { dismissed = [], keepIds = [] } = {}) {
  const today = todayLocal(now);
  const skip = new Set(dismissed);
  const keep = new Set(keepIds);
  const pool = items.filter((i) => isActive(i) && i.status === 'clasificado' && i.title !== 'Dictado original');
  for (let a = 0; a < pool.length; a++) {
    for (let b = a + 1; b < pool.length; b++) {
      const [x, y] = [pool[a], pool[b]].sort((p, q) => String(p.createdAt).localeCompare(String(q.createdAt)));
      const key = `unir:${x.id}|${y.id}`;
      if (x.type === y.type && !skip.has(key) && similar(x, y)) return { kind: 'unir', ids: [x.id, y.id], key };
    }
  }
  const stale = pool.filter((i) => i.type === 'tarea' && !i.due && !i.snoozedUntil && !i.starred && !i.pinned && !keep.has(i.id)
    && daysBetween(todayLocal(new Date(i.touchedAt ?? i.createdAt)), today) >= STALE_DAYS && !skip.has(`archivar:${i.id}`))
    .sort((p, q) => String(p.createdAt).localeCompare(String(q.createdAt)))
    .slice(0, 5);
  if (stale.length) return { kind: 'archivar', ids: stale.map((i) => i.id), key: stale.map((i) => `archivar:${i.id}`).join(',') };
  return null;
}

export function mergeInto(keep, drop, now) {
  const tags = [...new Set([...(keep.tags ?? []), ...(drop.tags ?? [])])].slice(0, 8);
  const extra = drop.summary && drop.summary !== keep.summary ? drop.summary : null;
  return [
    { ...keep, tags, summary: [keep.summary, extra].filter(Boolean).join(' · ').slice(0, 400) || null, due: keep.due ?? drop.due, time: keep.due ? keep.time : drop.time, starred: keep.starred || drop.starred },
    { ...drop, archivedAt: now.toISOString(), mergedInto: keep.id },
  ];
}

// ---------- cierre de la semana ----------

// El domingo de noche, una vez por semana.
export function shouldCloseWeek(now, moment, lastClosed) {
  return now.getDay() === 0 && moment === 'noche' && lastClosed !== todayLocal(now);
}

export function weekSummary(items, list, now) {
  const today = todayLocal(now);
  const from = addDays(today, -6);
  const inWeek = (iso) => { if (!iso) return false; const d = todayLocal(new Date(iso)); return d >= from && d <= today; };
  const done = items.filter((i) => inWeek(i.doneAt) || inWeek(i.lastDoneAt)).length;
  let daysMet = 0;
  for (let n = 0; n < 7; n++) {
    const d = addDays(today, -n);
    const h = d === list?.day ? { done: list.doneIds.length } : list?.history?.[d];
    if (h && h.done >= 3) daysMet++;
  }
  const next = addDays(today, 7);
  const upcoming = items.filter((i) => isActive(i) && (i.snoozedUntil?.date ?? i.due) && (i.snoozedUntil?.date ?? i.due) > today && (i.snoozedUntil?.date ?? i.due) <= next).length;
  const overdue = items.filter((i) => isActive(i) && i.status === 'clasificado' && i.type !== 'evento' && (i.snoozedUntil?.date ?? i.due) && (i.snoozedUntil?.date ?? i.due) < today).length;
  return { done, daysMet, upcoming, overdue };
}

export function weekText({ done, daysMet, upcoming, overdue }, streakDays) {
  const p = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const parts = [`Cierre de la semana: ${p(done, 'cosa hecha', 'cosas hechas')} y ${p(daysMet, 'día', 'días')} con el mínimo de 3 cumplido.`];
  if (streakDays > 1) parts.push(`Lleva una racha de ${streakDays} días. Moveré la cola con orgullo.`);
  if (overdue) parts.push(`Quedan ${p(overdue, 'pendiente vencido', 'pendientes vencidos')}; mañana los vemos con calma.`);
  parts.push(upcoming ? `Para la semana que viene hay ${p(upcoming, 'cosa con fecha', 'cosas con fecha')}.` : 'La semana que viene empieza despejada.');
  return parts.join(' ');
}

export const weekdayOf = (ymd) => parseLocalDate(ymd).getDay();
