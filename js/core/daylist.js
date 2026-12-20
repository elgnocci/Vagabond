// Lista del día: hasta 5 cosas en orden, mínimo 3 cumplidas. Lo que no se hizo pasa solo al día siguiente.
import { DEFAULT_SCHEDULE, addDays, parseLocalDate, todayLocal, hhmmOf } from './time.js';
import { isActive } from './items.js';

export const DAY_MAX = 5;
export const DAY_MIN = 3;
export const REMIND_AT = '08:00';
export const NIGHT_AT = '21:00'; // aviso para dejar lista la de mañana
export const PLAN_FROM = '18:00'; // desde esta hora se puede armar la lista de mañana
export const DEFAULT_REMINDERS = { morning: true, night: true };
const HISTORY_DAYS = 60;

export function emptyDay(day) {
  return { day, entries: [], doneIds: [], history: {}, remindedDay: null, next: null, nightRemindedDay: null };
}

const doneOn = (item, day) => [item?.doneAt, item?.lastDoneAt].some((iso) => iso && todayLocal(new Date(iso)) === day);

// Marca como hechas las de la lista que se completaron por otro camino (chat, agenda, otro equipo).
export function syncDone(list, items) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const add = list.entries.map((e) => e.id).filter((id) => !list.doneIds.includes(id) && doneOn(byId.get(id), list.day));
  return add.length ? { ...list, doneIds: [...list.doneIds, ...add] } : list;
}

// Al cambiar de día: guarda cómo le fue al anterior y arrastra lo pendiente, arriba y marcado «de ayer».
export function rollDay(list, items, today) {
  if (!list?.day) return emptyDay(today);
  if (list.day === today) return list;
  const prev = syncDone(list, items);
  const byId = new Map(items.map((i) => [i.id, i]));
  const done = prev.doneIds.filter((id) => prev.entries.some((e) => e.id === id)).length;
  const history = { ...(prev.history ?? {}) };
  if (prev.entries.length) history[prev.day] = { done, size: prev.entries.length };
  const cutoff = addDays(today, -HISTORY_DAYS);
  for (const d of Object.keys(history)) if (d < cutoff) delete history[d];
  const alive = (id) => byId.get(id) && isActive(byId.get(id));
  // Lo planeado la noche anterior va primero, en su orden; después lo que quedó pendiente.
  // Un plan para un día que ya pasó se trata como pendiente. Puede pasar de 5: la lista pide quitar.
  const planned = (prev.next?.entries ?? []).filter((e) => alive(e.id))
    .map((e) => ({ id: e.id, carried: prev.next.day !== today }));
  const carried = prev.entries
    .filter((e) => !prev.doneIds.includes(e.id) && alive(e.id) && !planned.some((p) => p.id === e.id))
    .map((e) => ({ id: e.id, carried: true }));
  return { day: today, entries: [...planned, ...carried], doneIds: [], history, remindedDay: prev.remindedDay ?? null, next: null, nightRemindedDay: prev.nightRemindedDay ?? null };
}

export function addToDay(list, id) {
  if (list.entries.some((e) => e.id === id)) return { list, ok: true };
  if (list.entries.length >= DAY_MAX) return { list, ok: false, full: true };
  return { list: { ...list, entries: [...list.entries, { id, carried: false }] }, ok: true };
}

export function removeFromDay(list, id) {
  return { ...list, entries: list.entries.filter((e) => e.id !== id), doneIds: list.doneIds.filter((x) => x !== id) };
}

export function moveInDay(list, id, dir) {
  const i = list.entries.findIndex((e) => e.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.entries.length) return list;
  const entries = [...list.entries];
  [entries[i], entries[j]] = [entries[j], entries[i]];
  return { ...list, entries };
}

export function markDayDone(list, id) {
  if (!list.entries.some((e) => e.id === id) || list.doneIds.includes(id)) return list;
  return { ...list, doneIds: [...list.doneIds, id] };
}

export const inDay = (list, id) => Boolean(list?.entries.some((e) => e.id === id));
export const isOverfull = (list) => list.entries.length > DAY_MAX;

export function dayProgress(list) {
  const done = list.doneIds.filter((id) => list.entries.some((e) => e.id === id)).length;
  return { done, total: list.entries.length, min: DAY_MIN, met: done >= DAY_MIN };
}

const isWorkDay = (ymd, schedule) => schedule.workDays.includes(parseLocalDate(ymd).getDay());

// Días seguidos cumpliendo el mínimo. Un día hábil sin cumplir corta; el fin de semana es opcional y no corta.
export function streak(list, today, schedule = DEFAULT_SCHEDULE) {
  let count = list.day === today && dayProgress(list).met ? 1 : 0;
  for (let n = 1; n <= HISTORY_DAYS; n++) {
    const d = addDays(today, -n);
    const h = list.history?.[d];
    if (h && h.done >= DAY_MIN) count++;
    else if (!isWorkDay(d, schedule)) continue;
    else break;
  }
  return count;
}

// ---------- Lista de mañana (se arma desde las 18:00) ----------

export const canPlanTomorrow = (now) => hhmmOf(now) >= PLAN_FROM;
export const tomorrowOf = (list) => addDays(list.day, 1);
export const nextEntries = (list) => (list.next?.day === tomorrowOf(list) ? list.next.entries : []);
export const inNext = (list, id) => nextEntries(list).some((e) => e.id === id);

// Pendientes de hoy que pasarán solos a mañana.
export const pendingToday = (list) => list.entries.filter((e) => !list.doneIds.includes(e.id));

export function addToNext(list, id) {
  const entries = nextEntries(list);
  if (entries.some((e) => e.id === id)) return { list, ok: true };
  if (entries.length >= DAY_MAX) return { list, ok: false, full: true };
  return { list: { ...list, next: { day: tomorrowOf(list), entries: [...entries, { id }] } }, ok: true };
}

export function removeFromNext(list, id) {
  return { ...list, next: { day: tomorrowOf(list), entries: nextEntries(list).filter((e) => e.id !== id) } };
}

export function moveInNext(list, id, dir) {
  const entries = [...nextEntries(list)];
  const i = entries.findIndex((e) => e.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= entries.length) return list;
  [entries[i], entries[j]] = [entries[j], entries[i]];
  return { ...list, next: { day: tomorrowOf(list), entries } };
}

// ---------- Recordatorios (cada uno se puede apagar en Ajustes) ----------

// Aviso de las 08:00: solo días hábiles, una vez, si la lista sigue vacía (si la armó anoche, no sale).
export function needsReminder(list, now, schedule = DEFAULT_SCHEDULE, reminders = DEFAULT_REMINDERS) {
  const today = todayLocal(now);
  return reminders.morning !== false && list.day === today && !list.entries.length && list.remindedDay !== today
    && isWorkDay(today, schedule) && hhmmOf(now) >= REMIND_AT;
}

// Aviso de las 21:00: si mañana es día hábil y todavía no planeó nada para mañana.
export function needsNightReminder(list, now, schedule = DEFAULT_SCHEDULE, reminders = DEFAULT_REMINDERS) {
  const today = todayLocal(now);
  return reminders.night !== false && list.day === today && !nextEntries(list).length && list.nightRemindedDay !== today
    && isWorkDay(addDays(today, 1), schedule) && hhmmOf(now) >= NIGHT_AT;
}
