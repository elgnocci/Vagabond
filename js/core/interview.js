// Convierte lo aprendido en la entrevista en contenedores, horario y capturas.
import { DEFAULT_SCHEDULE } from './time.js';
import { newCapture } from './items.js';

export const ANDY_AREA = 'Andy';
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'x';
const norm = (s) => String(s).trim().toLowerCase();

export function applyInterview(extracted, { now, existing = [] }) {
  const taken = new Set(existing.map((c) => `${c.kind}:${norm(c.name)}`));
  const containers = [];
  const add = (kind, name, nextStep = null) => {
    const key = `${kind}:${norm(name)}`;
    if (!name?.trim() || taken.has(key)) return;
    taken.add(key);
    containers.push({ id: `${kind === 'area' ? 'a' : 'p'}-${slug(name)}-${now.getTime().toString(36)}`, kind, name: name.trim(), nextStep, archivedAt: null });
  };
  for (const a of extracted?.areas ?? []) add('area', a);
  add('area', ANDY_AREA);
  for (const p of extracted?.projects ?? []) add('proyecto', p.name, p.nextStep ?? null);

  const schedule = { ...DEFAULT_SCHEDULE, ...(extracted?.schedule ?? {}) };
  const captures = (extracted?.pending ?? []).filter((t) => t?.trim()).map((text) => newCapture({ kind: 'texto', text: text.trim() }, now));
  return { containers, schedule, captures };
}

// Formulario de respaldo (sin IA): textos libres -> misma forma que entrega la entrevista.
export function parseForm({ wake, workStart, workEnd, sleep, workDays, areas, projects, pending }) {
  const lines = (t) => String(t ?? '').split(/\n|;/).map((s) => s.trim()).filter(Boolean);
  const HHMM = /^\d{2}:\d{2}$/;
  const schedule = {};
  for (const [k, v] of Object.entries({ wake, workStart, workEnd, sleep })) if (HHMM.test(v ?? '')) schedule[k] = v;
  if (Array.isArray(workDays) && workDays.length) schedule.workDays = [...workDays].sort();
  return {
    areas: String(areas ?? '').split(/,|\n/).map((s) => s.trim()).filter(Boolean),
    projects: lines(projects).map((l) => {
      const [name, ...rest] = l.split(':');
      return { name: name.trim(), nextStep: rest.join(':').trim() || null };
    }).filter((p) => p.name),
    schedule,
    pending: lines(pending),
  };
}
