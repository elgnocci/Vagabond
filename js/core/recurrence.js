// Repetición de recordatorios y opciones rápidas de "Posponer".
import { DEFAULT_SCHEDULE, todayLocal, addDays, parseLocalDate, minutesOf, daysBetween } from './time.js';

function addMonths(ymd, n) {
  const d = parseLocalDate(ymd);
  const day = d.getDate();
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, last));
  return todayLocal(target);
}

function step(ymd, every) {
  if (every === 'dia') return addDays(ymd, 1);
  if (every === 'semana') return addDays(ymd, 7);
  if (every === 'mes') return addMonths(ymd, 1);
  if (every === 'anio') return addMonths(ymd, 12);
  return null;
}

export function nextDue(item, completedOn) {
  const r = item.repeat;
  if (!r) return null;
  if (r.afterDays) return addDays(completedOn, r.afterDays);
  if (!item.due || !r.every) return null;
  // Desde el vencimiento original; si quedó atrás, avanzar hasta pasar la fecha en que se completó.
  let next = step(item.due, r.every);
  let guard = 0;
  while (next && daysBetween(completedOn, next) <= 0 && guard++ < 1000) next = step(next, r.every);
  return next;
}

export function snoozeTargets(now, s = DEFAULT_SCHEDULE) {
  const today = todayLocal(now);
  const mins = now.getHours() * 60 + now.getMinutes();
  const dow = now.getDay();
  const out = [];
  if (mins < minutesOf(s.workEnd)) {
    out.push({ key: 'esta_tarde', label: 'Esta tarde', date: today, time: s.workEnd });
  }
  out.push({ key: 'manana', label: 'Mañana', date: addDays(today, 1), time: null });
  const toSat = dow === 6 || dow === 0 ? (6 - dow + 7) % 7 || 7 : 6 - dow;
  out.push({ key: 'finde', label: 'El finde', date: addDays(today, toSat), time: null });
  const toMon = ((1 - dow + 7) % 7) || 7;
  out.push({ key: 'proxima_semana', label: 'Próxima semana', date: addDays(today, toMon), time: null });
  return out;
}
