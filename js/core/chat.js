// Lo que Andy propone hacer desde el chat se valida aquí antes de tocar nada.
import { todayLocal } from './time.js';
import { isActive, complete, archive, snooze } from './items.js';

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const CHAT_KINDS = ['capturar', 'posponer', 'hecho', 'archivar', 'fecha', 'hoy', 'manana', 'destacar', 'ninguna'];
const NONE = { kind: 'ninguna' };

export function cleanChatAction(raw, items, now) {
  if (!raw || !CHAT_KINDS.includes(raw.kind)) return NONE;
  const today = todayLocal(now);
  if (raw.kind === 'ninguna') return NONE;
  if (raw.kind === 'capturar') {
    const text = typeof raw.text === 'string' ? raw.text.trim().slice(0, 2000) : '';
    return text ? { kind: 'capturar', text } : NONE;
  }
  if (raw.kind === 'hoy' || raw.kind === 'manana') {
    // Para la lista de hoy o la de mañana: ítems existentes y cosas nuevas (que se anotan primero).
    const known = new Set(items.filter(isActive).map((i) => i.id));
    const ids = [...new Set((Array.isArray(raw.ids) ? raw.ids : []).map(String))].filter((id) => known.has(id)).slice(0, 5);
    const texts = (Array.isArray(raw.texts) ? raw.texts : []).filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim().slice(0, 300)).slice(0, 5);
    return ids.length || texts.length ? { kind: raw.kind, ids, texts } : NONE;
  }
  const item = items.find((i) => i.id === raw.id && isActive(i));
  if (!item) return NONE;
  if (raw.kind === 'hecho' || raw.kind === 'archivar') return { kind: raw.kind, id: item.id };
  if (raw.kind === 'destacar') return { kind: 'destacar', id: item.id, on: raw.on !== false };
  if (!ISO.test(String(raw.date ?? '')) || raw.date < today) return NONE;
  const time = HHMM.test(String(raw.time ?? '')) ? raw.time : null;
  return { kind: raw.kind, id: item.id, date: raw.date, time };
}

// Mover una fecha que puso el usuario siempre se confirma.
export function needsConfirm(action, item) {
  return action.kind === 'fecha' && Boolean(item?.due) && item.dueSource !== 'auto';
}

export function applyChatAction(action, item, now) {
  switch (action.kind) {
    case 'hecho': return complete(item, now);
    case 'archivar': return archive(item, now);
    case 'posponer': return snooze(item, { date: action.date, time: action.time });
    case 'destacar': return { ...item, starred: action.on };
    case 'fecha': return { ...item, due: action.date, time: action.time, dueSource: 'usuario', snoozedUntil: null };
    default: return item;
  }
}

export function cleanCites(cites, items) {
  const ids = new Set(items.map((i) => i.id));
  return [...new Set((Array.isArray(cites) ? cites : []).map(String))].filter((id) => ids.has(id)).slice(0, 4);
}
