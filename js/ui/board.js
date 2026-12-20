// Pinta el tablero. No decide nada: solo muestra y avisa a los handlers.
import { h } from './dom.js';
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

  const more = () => handlers.open(item.id, { swap: card.kind === 'principal' });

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

const MONTH_FMT = new Intl.DateTimeFormat('es-CL', { month: 'long' });
const WEEKDAY_FMT = new Intl.DateTimeFormat('es-CL', { weekday: 'long' });
const MOMENT_LABEL = { manana: 'mañana', tarde: 'tarde', noche: 'noche' };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const GEAR = () => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  for (const d of ['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1']) {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    s.append(p);
  }
  return s;
};

const tile = (cls, label, ...children) => h('section', { class: `tile ${cls}`, 'aria-label': label }, ...children);

// Tablero bento: Andy alto, fecha, próximo, lo principal, contadores y el resto como mosaicos anchos.
// ctx: {now, pinnedIds, moment, greeting, mood, renderAndyInto, counts:{overdue,revisar,done}, next:{time,title}|null,
//       notes:[texto], onSettings, onCounter(kind), onNext, dayTile: Node, dayHasItems, resurge: item|null, hidden:[clave]}
export function renderBoard(el, board, itemsById, handlers, ctx) {
  const { now = new Date(), pinnedIds = [] } = ctx;
  const hidden = new Set(ctx.hidden ?? []);
  const today = todayLocal(now);
  const live = (card) => card.itemIds.map((id) => itemsById.get(id)).filter((i) => i && isActive(i) && !snoozedAway(i, today));
  const cards = board?.cards ?? [];
  const out = [];

  for (const note of ctx.notes ?? []) out.push(h('p', { class: `tile note wide ${note.cls ?? ''}`, text: note.text }));

  // Andy
  const andyBox = h('div', { class: 'andy', id: 'andy' });
  ctx.renderAndyInto(andyBox);
  out.push(tile('t-andy', 'Andy', h('p', { class: 'k', text: 'Andy' }), andyBox, h('p', { class: 'say', text: board?.greeting || ctx.greeting || 'Un momento, estoy ordenando su día.' })));

  // Fecha
  out.push(tile('t-date', 'Fecha',
    h('div', { class: 'k-row' }, h('p', { class: 'k', text: cap(WEEKDAY_FMT.format(now)) }),
      h('button', { class: 'gear', type: 'button', 'aria-label': 'Ajustes', onclick: ctx.onSettings }, GEAR())),
    h('p', { class: 'big', text: String(now.getDate()) }),
    h('p', { class: 'sub', text: `${MONTH_FMT.format(now)} · ${MOMENT_LABEL[ctx.moment] ?? ''}` })));

  // Próximo
  if (!hidden.has('proximo')) out.push(h('button', { class: 'tile t-next', type: 'button', onclick: ctx.onNext, 'aria-label': 'Ver agenda' },
    h('p', { class: 'k', text: 'Próximo' }),
    h('p', { class: 'mid', text: ctx.next?.time ?? '—' }),
    h('p', { class: 'sub', text: ctx.next?.title ?? 'Sin más citas hoy' })));

  if (hidden.has('proximo')) out.at(-1).classList.add('span2'); // la fecha ocupa la fila si no hay «Próximo»

  // Mi lista de hoy: si tiene cosas, reemplaza a «Lo principal».
  if (ctx.dayTile) out.push(ctx.dayTile);

  // Lo principal (o día tranquilo)
  const principal = cards.find((c) => c.kind === 'principal');
  const pItems = principal && !ctx.dayHasItems ? live(principal) : [];
  if (ctx.dayHasItems) {
    // nada: la lista del día manda
  } else if (pItems.length) {
    out.push(tile('t-main wide', 'Lo principal hoy',
      h('p', { class: 'k', text: 'Lo principal hoy' }),
      principal.why && h('p', { class: 'why', text: principal.why }),
      h('ol', { class: 'rows' }, pItems.map((item, index) => itemRow(item, { card: principal, index, now, handlers, pinnedIds, nightOverdue: false }))),
    ));
  } else {
    const calm = cards.find((c) => c.kind === 'tranquilo');
    out.push(tile('t-calm wide', 'Día tranquilo', h('p', { class: 'k', text: 'Día tranquilo' }),
      h('p', { class: 'say', text: calm?.why || 'Nada urgente por ahora. Si algo aparece, aquí estaré.' })));
  }

  // Contadores
  const counter = (kind, label, n) => h('button', { class: `tile t-count c-${kind}`, type: 'button', onclick: () => ctx.onCounter(kind), 'aria-label': `${label}: ${n}` },
    h('p', { class: 'k', text: label }), h('p', { class: 'count-n', text: String(n) }));
  if (!hidden.has('contadores')) {
    out.push(h('div', { class: 'counts wide' },
      counter('vencidos', 'Vencido', ctx.counts.overdue),
      counter('revisar', 'Revisar', ctx.counts.revisar),
      counter('hechas', 'Hechas', ctx.counts.done)));
  }

  // Resurge: una destacada del pasado, una por día.
  if (ctx.resurge && !hidden.has('resurge')) {
    const r = ctx.resurge;
    out.push(h('button', { type: 'button', class: 'tile t-resurge wide', onclick: () => handlers.open(r.id, {}), 'aria-label': `Resurge: ${r.title}. Ver ficha` },
      h('p', { class: 'k', text: '⭐ Resurge' }),
      h('p', { class: 'r-title', text: r.title }),
      r.summary ? h('p', { class: 'why', text: r.summary }) : null));
  }

  // Resto: recordatorios, agenda (si hay más de una cita), proyectos
  for (const card of cards) {
    if (hidden.has(card.kind)) continue;
    if (card.kind === 'recordatorios') {
      const items = live(card);
      if (!items.length) continue;
      const night = board.moment === 'noche';
      out.push(tile('t-list wide', card.title, h('p', { class: 'k', text: night ? '¿Qué hacemos con lo vencido?' : card.title }),
        card.why && h('p', { class: 'why', text: card.why }),
        h('ol', { class: 'rows' }, items.map((item, index) => itemRow(item, { card, index, now, handlers, pinnedIds,
          nightOverdue: night && effectiveDue(item) && daysBetween(today, effectiveDue(item)) < 0 })))));
    } else if (card.kind === 'agenda') {
      const items = live(card);
      if (items.length < 2) continue;
      out.push(tile('t-list t-agenda wide', card.title, h('p', { class: 'k', text: card.title }),
        h('ol', { class: 'rows' }, items.map((item, index) => itemRow(item, { card, index, now, handlers, pinnedIds, nightOverdue: false })))));
    } else if (card.kind === 'proyecto') {
      out.push(tile('t-proj wide', card.title,
        h('span', { class: 'badge', 'aria-hidden': 'true', text: card.title.charAt(0).toUpperCase() }),
        h('div', {}, h('p', { class: 'p-name', text: card.title }), card.why && h('p', { class: 'why', text: card.why }))));
    }
  }
  el.replaceChildren(...out);
}
