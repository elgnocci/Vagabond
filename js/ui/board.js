// Pinta el tablero. No decide nada: solo muestra y avisa a los handlers.
import { h } from './dom.js';
import { openSheet } from './sheet.js';
import { todayLocal, daysBetween, parseLocalDate } from '../core/time.js';
import { isActive, effectiveDue } from '../core/items.js';
import { snoozedAway } from '../core/board.js';

const DAY_FMT = new Intl.DateTimeFormat('es-CL', { weekday: 'short', day: 'numeric', month: 'short' });

export function dueLabel(item, now) {
  const due = effectiveDue(item);
  if (!due) return item.area ? item.area : '';
  const d = daysBetween(todayLocal(now), due);
  const at = item.snoozedUntil ? item.snoozedUntil.time : item.time;
  const time = at ? ` · ${at}` : '';
  if (d < 0) return d === -1 ? 'Venció ayer' : `Venció hace ${-d} días`;
  if (d === 0) return `Hoy${time}`;
  if (d === 1) return `Mañana${time}`;
  return `${DAY_FMT.format(parseLocalDate(due))}${time}`;
}

const ICON_CHECK = () => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', 'M5 12.5l4.5 4.5L19 7.5');
  s.append(p);
  return s;
};

function itemRow(item, { card, index, now, handlers, pinnedIds, nightOverdue }) {
  const late = effectiveDue(item) && daysBetween(todayLocal(now), effectiveDue(item)) < 0;
  const pinned = pinnedIds.includes(item.id) || item.pinned;
  const meta = dueLabel(item, now);

  const check = h('button', { class: 'check', type: 'button', 'aria-label': `Hecho: ${item.title}`, onclick: (e) => {
    e.currentTarget.closest('.row').classList.add('leaving');
    handlers.done(item.id);
  } }, ICON_CHECK());

  const more = () => itemMenu(item, handlers, { swap: card.kind === 'principal', pinned });

  const text = h('button', { class: 'row-main', type: 'button', onclick: more, 'aria-label': `${item.title}. Más opciones` },
    h('span', { class: 'row-title', text: item.title }),
    meta && h('span', { class: `row-meta${late ? ' late' : ''}`, text: meta }),
  );

  const children = [
    card.kind === 'principal' ? h('span', { class: `num${index === 0 ? ' first' : ''}`, 'aria-hidden': 'true', text: String(index + 1) }) : null,
    text,
    pinned ? h('span', { class: 'pin', title: 'Fijado', 'aria-label': 'Fijado', text: '•' }) : null,
    card.kind === 'revisar' ? null : check, // lo dudoso se corrige, no se marca hecho
  ];
  const row = h('li', { class: 'row', 'data-id': item.id }, ...children);

  if (nightOverdue) {
    row.classList.add('with-chips');
    row.append(h('div', { class: 'chips' },
      h('button', { class: 'chip', type: 'button', onclick: () => handlers.night(item.id, 'manana') }, 'Mañana'),
      h('button', { class: 'chip', type: 'button', onclick: () => handlers.night(item.id, 'otro') }, 'Otro día'),
      h('button', { class: 'chip', type: 'button', onclick: () => handlers.night(item.id, 'nada') }, 'Ya no importa'),
    ));
  }
  return row;
}

// Menú de un ítem (tablero y agenda).
export async function itemMenu(item, handlers, { swap = false, pinned = false } = {}) {
  const options = [
    { label: 'Posponer…', value: 'snooze', primary: true },
    swap && { label: 'Cambiar por otra', value: 'swap' },
    { label: pinned ? 'Soltar' : 'Fijar en el tablero', value: 'pin' },
    item.dueSource === 'auto' && { label: 'Quitar fecha', value: 'clearDate' },
    { label: 'No me importa', value: 'dismiss' },
  ].filter(Boolean);
  const choice = await openSheet({ title: item.title, message: item.summary ?? null, options });
  if (choice) handlers[choice](item.id);
}

export function renderBoard(el, board, itemsById, handlers, { now = new Date(), pinnedIds = [] } = {}) {
  const cards = [];
  for (const card of board?.cards ?? []) {
    const items = card.itemIds.map((id) => itemsById.get(id)).filter((i) => i && isActive(i) && !snoozedAway(i, todayLocal(now)));
    const standalone = card.kind === 'tranquilo' || (card.kind === 'proyecto' && card.why);
    if (!standalone && !items.length) continue; // ya resuelto: la tarjeta se va sola
    const nightOverdue = board.moment === 'noche' && card.kind === 'recordatorios';
    const body = card.kind === 'tranquilo'
      ? h('p', { class: 'calm', text: 'Puede tomarse el día con calma. Si algo aparece, aquí estaré.' })
      : !items.length ? null
      : h('ol', { class: 'rows' }, items.map((item, index) => itemRow(item, {
        card, index, now, handlers, pinnedIds,
        nightOverdue: nightOverdue && daysBetween(todayLocal(now), effectiveDue(item) ?? todayLocal(now)) < 0,
      })));
    cards.push(h('section', { class: `card k-${card.kind}`, 'aria-label': card.title },
      h('h2', { class: 'card-title', text: card.title }),
      card.why && h('p', { class: 'why', text: card.why }),
      body,
    ));
  }
  el.replaceChildren(...cards);
}
