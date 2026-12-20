// Modelo de ítems: captura original + versión ordenada por Andy.
import { todayLocal } from './time.js';
import { nextDue } from './recurrence.js';

export const TYPES = ['tarea', 'idea', 'nota', 'evento', 'recordatorio'];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const CONFIDENCE_MIN = 0.6;

const uid = () =>
  globalThis.crypto?.randomUUID?.() ?? `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export function newCapture({ kind, text = '', imageUrl = null, imageUrls = null }, now) {
  const urls = (imageUrls ?? (imageUrl ? [imageUrl] : [])).slice(0, 3);
  return {
    id: uid(),
    createdAt: now.toISOString(),
    original: { kind, text, imageUrl: urls[0] ?? null, imageUrls: urls },
    status: 'pendiente',
    type: null,
    title: null,
    summary: null,
    tags: [],
    area: null,
    project: null,
    parentId: null,
    due: null,
    time: null,
    dueSource: null,
    importance: 'normal',
    repeat: null,
    doneAt: null,
    snoozedUntil: null,
    archivedAt: null,
    pinned: false,
    starred: false,
  };
}

function cleanRepeat(r) {
  if (!r || typeof r !== 'object') return null;
  if (['dia', 'semana', 'mes', 'anio'].includes(r.every)) return { every: r.every };
  const n = Number(r.afterDays);
  if (Number.isInteger(n) && n > 0 && n < 3650) return { afterDays: n };
  return null;
}

function fromPiece(base, p) {
  let doubtful = !(Number(p.confidence) >= CONFIDENCE_MIN);
  let type = p.type;
  if (!TYPES.includes(type)) { type = 'nota'; doubtful = true; }
  let due = p.due ?? null;
  if (due !== null && !ISO_DATE.test(String(due))) { due = null; doubtful = true; }
  const time = due && HHMM.test(String(p.time ?? '')) ? p.time : null;
  return {
    ...base,
    status: doubtful ? 'revisar' : 'clasificado',
    type,
    title: String(p.title ?? '').slice(0, 140) || base.original.text.slice(0, 80),
    summary: p.summary ? String(p.summary).slice(0, 400) : null,
    tags: Array.isArray(p.tags) ? p.tags.map(String).slice(0, 8) : [],
    area: p.area ? String(p.area) : null,
    project: p.project ? String(p.project) : null,
    due,
    time,
    dueSource: due ? 'auto' : null,
    importance: p.importance === 'importante' ? 'importante' : 'normal',
    repeat: cleanRepeat(p.repeat),
  };
}

export function applyClassification(item, result) {
  const pieces = Array.isArray(result?.pieces) ? result.pieces.filter(Boolean) : [];
  if (pieces.length === 0) return [{ ...item, status: 'revisar', type: 'nota', title: item.original.text.slice(0, 80) }];
  if (pieces.length === 1) return [fromPiece(item, pieces[0])];
  const backup = { ...item, status: 'clasificado', type: 'nota', title: 'Dictado original', summary: item.original.text.slice(0, 400) };
  const children = pieces.map((p) => {
    const child = { ...item, id: uid(), parentId: item.id, original: { kind: item.original.kind, text: '', imageUrl: item.original.imageUrl, imageUrls: item.original.imageUrls ?? [] } };
    return fromPiece(child, p);
  });
  return [backup, ...children];
}

export function complete(item, now) {
  const next = nextDue(item, todayLocal(now));
  if (next) return { ...item, due: next, snoozedUntil: null, lastDoneAt: now.toISOString() };
  return { ...item, doneAt: now.toISOString() };
}

// Cuántas cosas se hicieron hoy (incluye repeticiones completadas hoy).
export function doneToday(items, now) {
  const today = todayLocal(now);
  const isToday = (iso) => Boolean(iso) && todayLocal(new Date(iso)) === today;
  return items.filter((i) => isToday(i.doneAt) || isToday(i.lastDoneAt)).length;
}

export function archive(item, now) {
  return { ...item, archivedAt: now.toISOString() };
}

export function snooze(item, { date, time = null }) {
  return { ...item, snoozedUntil: { date, time } };
}

export function isActive(item) {
  return !item.doneAt && !item.archivedAt;
}

// Fecha efectiva: si está pospuesto, manda la fecha de posponer.
export function effectiveDue(item) {
  return item.snoozedUntil?.date ?? item.due ?? null;
}
