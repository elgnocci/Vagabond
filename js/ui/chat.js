// Pantalla de chat: historial, citas tocables, deshacer y confirmaciones.
import { h } from './dom.js';

const TYPE = { tarea: 'Tarea', idea: 'Idea', nota: 'Nota', evento: 'Evento', recordatorio: 'Recordatorio' };
const SHORT = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short' });
export const SUGGESTIONS = ['¿Qué tengo hoy?', 'Armar mi lista de hoy', 'Resumen de la semana', 'Ideas sueltas'];

const titleOf = (item) => item.title || item.original?.text || 'Sin título';

function citeLabel(item) {
  const t = titleOf(item);
  const when = item.createdAt ? SHORT.format(new Date(item.createdAt)) : '';
  return `${TYPE[item.type] ?? 'Ítem'} · ${t.length > 28 ? `${t.slice(0, 27)}…` : t}${when && item.type === 'nota' ? ` · ${when}` : ''}`;
}

function bubble(msg, itemsById, handlers) {
  if (msg.from === 'me') {
    const urls = (msg.imageUrls ?? (msg.imageUrl ? [msg.imageUrl] : [])).filter((u) => typeof u === 'string' && (u.startsWith('/_blob/') || u.startsWith('https://')));
    return h('div', { class: 'msg from-me' },
      urls.length ? h('div', { class: `msg-imgs n${urls.length}` }, urls.map((src, n) => h('img', { src, alt: `Foto enviada ${n + 1}`, class: 'msg-img' }))) : null,
      msg.text ? h('p', { text: msg.text }) : null);
  }
  const parts = [h('p', { text: msg.text })];
  const cites = (msg.cites ?? []).map((id) => itemsById.get(id)).filter(Boolean);
  if (cites.length) {
    parts.push(h('div', { class: 'cites' }, cites.map((item) =>
      h('button', { type: 'button', class: 'cite', onclick: () => handlers.cite(item.id) }, citeLabel(item)))));
  }
  if (msg.confirm && msg.state === 'pending') {
    parts.push(h('div', { class: 'msg-actions' },
      h('button', { type: 'button', class: 'link', onclick: () => handlers.confirm(msg.id, true) }, 'Sí, cambiar'),
      h('button', { type: 'button', class: 'link', onclick: () => handlers.confirm(msg.id, false) }, 'No')));
  } else if (msg.openDay) {
    parts.push(h('div', { class: 'msg-actions' },
      h('button', { type: 'button', class: 'link', onclick: () => handlers.openDay(msg.openDay) }, msg.openDay === 'manana' ? 'Armar la de mañana' : 'Armar mi lista')));
  } else if (msg.suggest && msg.state === 'pending') {
    parts.push(h('div', { class: 'msg-actions' },
      h('button', { type: 'button', class: 'link', onclick: () => handlers.suggest(msg.id, true) }, 'Sí'),
      h('button', { type: 'button', class: 'link', onclick: () => handlers.suggest(msg.id, false) }, 'Ahora no')));
  } else if (msg.suggest && msg.state === 'declined') {
    parts.push(h('p', { class: 'msg-note', text: 'Lo dejamos así.' }));
  } else if (msg.undo && msg.state === 'done') {
    parts.push(h('div', { class: 'msg-actions' },
      h('button', { type: 'button', class: 'link', onclick: () => handlers.undo(msg.id) }, 'Deshacer')));
  } else if (msg.state === 'undone') {
    parts.push(h('p', { class: 'msg-note', text: 'Deshecho.' }));
  }
  return h('div', { class: `msg from-andy${msg.thinking ? ' thinking' : ''}` }, ...parts);
}

export function renderChat(logEl, messages, itemsById, handlers) {
  const nearBottom = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 120;
  if (!messages.length) {
    logEl.replaceChildren(h('div', { class: 'msg from-andy' }, h('p', { text: 'Dígame lo que quiera anotar, pregúnteme por sus notas o pídame que mueva algo. Para eso estoy.' })));
  } else {
    logEl.replaceChildren(...messages.map((m) => bubble(m, itemsById, handlers)));
  }
  if (nearBottom || messages.at(-1)?.from === 'me' || messages.at(-1)?.thinking) logEl.scrollTop = logEl.scrollHeight;
}

export function renderSuggestions(el, onPick) {
  el.replaceChildren(...SUGGESTIONS.map((t) => h('button', { type: 'button', class: 'sugg', onclick: () => onPick(t) }, t)));
}
