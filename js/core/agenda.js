// Agrupa lo activo para la agenda: vencido, hoy y 7 días, sin fecha, notas e ideas.
import { todayLocal, addDays, parseLocalDate } from './time.js';
import { isActive, effectiveDue } from './items.js';

export const AGENDA_DAYS = 7;
const DAY_FMT = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
const timeOf = (i) => i.snoozedUntil?.time ?? i.time ?? '99:99';
const isBackup = (i, all) => all.some((c) => c.parentId === i.id);
const actionable = (i) => i.type === 'tarea' || i.type === 'recordatorio';

export function agendaGroups(items, now) {
  const today = todayLocal(now);
  const last = addDays(today, AGENDA_DAYS);
  const active = items.filter((i) => isActive(i) && i.status !== 'pendiente');
  const groups = [];
  const late = active.filter((i) => effectiveDue(i) && effectiveDue(i) < today);
  if (late.length) groups.push({ key: 'late', label: 'Vencido', items: late });
  for (let d = today; d <= last; d = addDays(d, 1)) {
    const list = active.filter((i) => effectiveDue(i) === d).sort((a, b) => timeOf(a).localeCompare(timeOf(b)));
    if (!list.length) continue;
    const name = d === today ? 'Hoy' : d === addDays(today, 1) ? 'Mañana' : DAY_FMT.format(parseLocalDate(d));
    groups.push({ key: d, label: name.charAt(0).toUpperCase() + name.slice(1), items: list });
  }
  const undatedAll = active.filter((i) => !effectiveDue(i) && !isBackup(i, items));
  return {
    groups,
    undated: undatedAll.filter(actionable),
    notes: undatedAll.filter((i) => !actionable(i)),
  };
}
