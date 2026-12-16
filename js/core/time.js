// Momentos del día y fechas locales. Nunca usar toISOString() para "hoy".

export const DEFAULT_SCHEDULE = Object.freeze({
  wake: '07:00',
  workStart: '09:00',
  workEnd: '18:00',
  sleep: '23:00',
  workDays: [1, 2, 3, 4, 5],
});

const pad = (n) => String(n).padStart(2, '0');

export function minutesOf(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function hhmmOf(d) {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function todayLocal(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseLocalDate(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(ymd, n) {
  const d = parseLocalDate(ymd);
  d.setDate(d.getDate() + n);
  return todayLocal(d);
}

export function daysBetween(a, b) {
  const ms = parseLocalDate(b) - parseLocalDate(a);
  return Math.round(ms / 86400000);
}

export function isWeekend(d, s = DEFAULT_SCHEDULE) {
  return !s.workDays.includes(d.getDay());
}

export function momentOfDay(d, s = DEFAULT_SCHEDULE) {
  const now = d.getHours() * 60 + d.getMinutes();
  if (now < minutesOf(s.wake)) return 'noche';
  if (now < minutesOf(s.workStart)) return 'manana';
  if (now < minutesOf(s.workEnd)) return 'tarde';
  return 'noche';
}

export function isWorkTime(d, s = DEFAULT_SCHEDULE) {
  return !isWeekend(d, s) && momentOfDay(d, s) === 'tarde';
}
