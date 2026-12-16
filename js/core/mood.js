// Estado de Andy: reacciona al día, nunca castiga.
import { DEFAULT_SCHEDULE, momentOfDay, todayLocal, daysBetween } from './time.js';
import { isActive, effectiveDue } from './items.js';

export const ABSENCE_DAYS = 3;

export function overdueItems(items, now) {
  const today = todayLocal(now);
  return items.filter((i) => isActive(i) && effectiveDue(i) && daysBetween(effectiveDue(i), today) > 0);
}

export function andyMood({ now, items, lastOpenAt, schedule = DEFAULT_SCHEDULE }) {
  if (lastOpenAt && daysBetween(todayLocal(new Date(lastOpenAt)), todayLocal(now)) >= ABSENCE_DAYS) return 'feliz_de_verte';
  if (momentOfDay(now, schedule) === 'noche') return 'durmiendo';
  if (overdueItems(items, now).length > 0) return 'preocupado';
  return 'contento';
}
