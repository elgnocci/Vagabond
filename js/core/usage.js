// Contador de llamadas a Claude por mes: aviso al 80 %, modo ahorro al 100 %. Nunca se apaga.
export const DEFAULT_LIMIT = 400;
const WARN_RATIO = 0.8;

const monthOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export function recordCall(usage, now) {
  const month = monthOf(now);
  const calls = usage?.month === month ? usage.calls + 1 : 1;
  return { month, calls };
}

// Con `now`, un contador de un mes anterior ya no cuenta.
export function usageLevel(usage, limit = DEFAULT_LIMIT, now = null) {
  if (!usage || (now && usage.month !== monthOf(now))) return 'normal';
  if (usage.calls >= limit) return 'ahorro';
  if (usage.calls >= limit * WARN_RATIO) return 'aviso';
  return 'normal';
}

export function tierFor(task, level) {
  if (task === 'clasificar' || level === 'ahorro') return 'quick';
  return 'default';
}
