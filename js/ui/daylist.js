// Mosaico «Mi lista de hoy» y el panel para armarla.
import { h } from './dom.js';
import { openPanel } from './sheet.js';
import { DAY_MAX, DAY_MIN, dayProgress, isOverfull } from '../core/daylist.js';

const SVG = 'http://www.w3.org/2000/svg';
function glyph(d) {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(SVG, 'path');
  p.setAttribute('d', d);
  s.append(p);
  return s;
}
const CHECK = 'M5 12.5l4.5 4.5L19 7.5';
const UP = 'M6 15l6-6 6 6';
const DOWN = 'M6 9l6 6 6-6';
const X = 'M6 6l12 12M18 6L6 18';

function meter(done, total) {
  const cells = [];
  for (let n = 0; n < DAY_MAX; n++) {
    cells.push(h('span', { class: `seg${n < done ? ' on' : ''}${n === DAY_MIN - 1 ? ' goal' : ''}${n >= total ? ' empty' : ''}` }));
  }
  return h('div', { class: 'day-meter', role: 'img', 'aria-label': `${done} de ${DAY_MIN} mínimo, ${done} de ${total} en la lista` }, cells);
}

// ctx: {now, streak, handlers:{done, open, move, remove, add, plan}, dueLabel, tomorrow: null | {count}}
export function renderDayTile(list, itemsById, ctx) {
  const { handlers } = ctx;
  const entries = list.entries.map((e) => ({ ...e, item: itemsById.get(e.id) })).filter((e) => e.item);
  const { done } = dayProgress(list);
  const over = isOverfull(list);
  // Desde las 18:00: pie para dejar armada la de mañana.
  const tomorrow = ctx.tomorrow ? h('div', { class: 'tomorrow' },
    h('p', { class: 'why', text: ctx.tomorrow.count ? `Mañana: ${ctx.tomorrow.count} de ${DAY_MAX}` : 'Mañana: sin armar' }),
    h('button', { type: 'button', class: 'link', onclick: handlers.plan }, ctx.tomorrow.count ? 'Ver mañana' : 'Armar mañana')) : null;

  if (!entries.length) {
    return h('section', { class: 'tile t-day empty wide', 'aria-label': 'Mi lista de hoy' },
      h('p', { class: 'k', text: 'Mi lista de hoy' }),
      h('p', { class: 'say', text: 'Elija hasta 5 cosas, en orden. Con 3 el día está cumplido.' }),
      ctx.streak > 0 ? h('p', { class: 'why', text: `Racha: ${ctx.streak} ${ctx.streak === 1 ? 'día' : 'días'}` }) : null,
      h('button', { type: 'button', class: 'opt pri', onclick: handlers.add }, 'Armar mi lista'),
      tomorrow);
  }

  const status = done >= DAY_MIN ? `Mínimo cumplido · ${done}/${entries.length}` : `${done} de ${DAY_MIN} mínimo · ${done}/${entries.length}`;
  const rows = entries.map(({ id, carried, item: raw }, index) => {
    const item = { ...raw, title: raw.title || raw.original?.text || 'Sin título' };
    const isDone = list.doneIds.includes(id);
    const meta = [carried ? 'De ayer' : null, ctx.dueLabel(item)].filter(Boolean).join(' · ');
    const small = (d, label, onclick, disabled = false) => h('button', { type: 'button', class: 'mini', 'aria-label': label, disabled, onclick }, glyph(d));
    return h('li', { class: `row${isDone ? ' is-done' : ''}`, 'data-id': id },
      h('span', { class: `num${index < DAY_MIN ? ' first' : ''}`, 'aria-hidden': 'true', text: String(index + 1) }),
      h('button', { class: 'row-main', type: 'button', onclick: () => handlers.open(id), 'aria-label': `${item.title}. Ver ficha` },
        h('span', { class: 'row-title', text: item.title }),
        meta ? h('span', { class: `row-meta${carried ? ' carried' : ''}`, text: meta }) : null),
      isDone ? null : h('div', { class: 'order' },
        over ? small(X, `Quitar de hoy: ${item.title}`, () => handlers.remove(id))
          : [small(UP, `Subir: ${item.title}`, () => handlers.move(id, -1), index === 0),
            small(DOWN, `Bajar: ${item.title}`, () => handlers.move(id, 1), index === entries.length - 1)]),
      h('button', { class: `check${isDone ? ' on' : ''}`, type: 'button', disabled: isDone,
        'aria-label': isDone ? `Hecho: ${item.title}` : `Marcar hecho: ${item.title}`,
        onclick: () => handlers.done(id) }, glyph(CHECK)));
  });

  return h('section', { class: `tile t-day wide${done >= DAY_MIN ? ' met' : ''}`, 'aria-label': 'Mi lista de hoy' },
    h('div', { class: 'k-row' }, h('p', { class: 'k', text: 'Mi lista de hoy' }),
      ctx.streak > 0 ? h('p', { class: 'streak', text: `Racha ${ctx.streak}` }) : null),
    h('p', { class: 'day-status', text: status }),
    meter(done, entries.length),
    over ? h('p', { class: 'note-inline', text: `Se juntaron ${entries.length}. Quite ${entries.length - DAY_MAX} para quedar en ${DAY_MAX}.` }) : null,
    h('ol', { class: 'rows' }, rows),
    entries.length < DAY_MAX ? h('button', { type: 'button', class: 'link add', onclick: handlers.add }, `+ Agregar (${entries.length} de ${DAY_MAX})`) : null,
    tomorrow);
}

// Panel para armar la lista de hoy y, desde las 18:00, la de mañana.
// Cada pestaña: {key, label, newHint, empty, count(), candidates(), planned()?: [{id,title}], pendingCount?,
//   onAdd(id), onAddText(text) → true si entró, onMove?(id, dir), onRemove?(id)}
export function openDayPicker({ tabs, start }) {
  let current = tabs.find((t) => t.key === start) ?? tabs[0];
  const body = h('div', { class: 'pick-body' });
  const small = (d, label, onclick, disabled = false) => h('button', { type: 'button', class: 'mini', 'aria-label': label, disabled, onclick }, glyph(d));

  const paint = (focusInput = false) => {
    const t = current;
    const n = t.count();
    const full = n >= DAY_MAX;
    const input = h('input', { type: 'text', class: 'f-input', placeholder: t.newHint, 'aria-label': t.newHint, enterkeyhint: 'done', disabled: full });
    const addText = async () => {
      const text = input.value.trim();
      if (!text || full) return;
      input.value = '';
      if (await t.onAddText(text)) paint(true);
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addText(); } });

    const planned = t.planned ? t.planned() : [];
    const plannedList = planned.length ? h('ol', { class: 'rows planned' }, planned.map((it, index) => h('li', { class: 'row' },
      h('span', { class: `num${index < DAY_MIN ? ' first' : ''}`, 'aria-hidden': 'true', text: String(index + 1) }),
      h('span', { class: 'row-main static' }, h('span', { class: 'row-title', text: it.title })),
      h('div', { class: 'order' },
        small(UP, `Subir: ${it.title}`, () => { t.onMove(it.id, -1); paint(); }, index === 0),
        small(X, `Quitar de mañana: ${it.title}`, () => { t.onRemove(it.id); paint(); }))))) : null;

    const candidates = t.candidates();
    const list = h('ul', { class: 'rows pick' }, candidates.map((item) => h('li', {},
      h('button', { type: 'button', class: 'pick-row', disabled: full, onclick: async () => {
        if (current.count() >= DAY_MAX) return;
        if (await t.onAdd(item.id)) paint();
      } }, h('span', { class: 'plus', 'aria-hidden': 'true', text: '+' }), h('span', { class: 'row-title', text: item.title })))));

    body.replaceChildren(
      h('p', { class: 'why', text: `${n} de ${DAY_MAX} en ${t.key === 'manana' ? 'la lista de mañana' : 'la lista de hoy'}.` }),
      t.pendingCount ? h('p', { class: 'why', text: t.pendingCount === 1 ? 'Si no la termina, la que queda de hoy se suma sola al final.' : `Si no las termina, las ${t.pendingCount} que quedan de hoy se suman solas al final.` }) : null,
      plannedList,
      h('div', { class: 'inline' }, input, h('button', { type: 'button', class: 'opt pri', disabled: full, onclick: addText }, 'Agregar')),
      candidates.length ? h('p', { class: 'f-label', text: 'De lo pendiente' }) : h('p', { class: 'why', text: t.empty }),
      list,
    );
    if (focusInput && !full) input.focus();
  };

  const tabRow = tabs.length > 1 ? h('div', { class: 'pick-tabs', role: 'tablist', 'aria-label': 'Qué lista' }, tabs.map((t) => {
    const b = h('button', { type: 'button', role: 'tab', class: 'chip toggle', 'aria-selected': String(t === current), 'aria-pressed': String(t === current), onclick: () => {
      current = t;
      for (const x of tabRow.children) { const on = x === b; x.setAttribute('aria-selected', String(on)); x.setAttribute('aria-pressed', String(on)); }
      paint();
    } }, t.label);
    return b;
  })) : null;

  paint();
  return openPanel(tabs.length > 1 ? 'Mi lista' : 'Mi lista de hoy', [tabRow, body].filter(Boolean));
}
