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

// ctx: {now, streak, handlers:{done, open, move, remove, add}, dueLabel}
export function renderDayTile(list, itemsById, ctx) {
  const { handlers } = ctx;
  const entries = list.entries.map((e) => ({ ...e, item: itemsById.get(e.id) })).filter((e) => e.item);
  const { done } = dayProgress(list);
  const over = isOverfull(list);

  if (!entries.length) {
    return h('section', { class: 'tile t-day empty wide', 'aria-label': 'Mi lista de hoy' },
      h('p', { class: 'k', text: 'Mi lista de hoy' }),
      h('p', { class: 'say', text: 'Elija hasta 5 cosas, en orden. Con 3 el día está cumplido.' }),
      ctx.streak > 0 ? h('p', { class: 'why', text: `Racha: ${ctx.streak} ${ctx.streak === 1 ? 'día' : 'días'}` }) : null,
      h('button', { type: 'button', class: 'opt pri', onclick: handlers.add }, 'Armar mi lista'));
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
    entries.length < DAY_MAX ? h('button', { type: 'button', class: 'link add', onclick: handlers.add }, `+ Agregar (${entries.length} de ${DAY_MAX})`) : null);
}

// Panel para armar la lista: escribir algo nuevo o elegir de lo pendiente.
// onAdd(id) y onAddText(text) devuelven true si entró.
export function openDayPicker({ candidates, count, onAdd, onAddText }) {
  let n = count;
  const counter = h('p', { class: 'why' });
  const paintCount = () => { counter.textContent = `${n} de ${DAY_MAX} en la lista de hoy.`; };
  paintCount();
  const full = () => n >= DAY_MAX;
  const buttons = [];
  const refreshButtons = () => { for (const b of buttons) if (b.dataset.added !== '1') b.disabled = full(); };

  const input = h('input', { type: 'text', class: 'f-input', placeholder: 'Algo nuevo para hoy', 'aria-label': 'Algo nuevo para hoy', enterkeyhint: 'done' });
  const addText = async () => {
    const text = input.value.trim();
    if (!text || full()) return;
    input.value = '';
    if (await onAddText(text)) { n++; paintCount(); refreshButtons(); }
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addText(); } });

  const list = h('ul', { class: 'rows pick' }, candidates.map((item) => {
    const b = h('button', { type: 'button', class: 'pick-row', disabled: full(), onclick: async () => {
      if (b.dataset.added === '1' || full()) return;
      if (await onAdd(item.id)) {
        b.dataset.added = '1';
        b.disabled = true;
        b.firstChild.textContent = '✓';
        n++; paintCount(); refreshButtons();
      }
    } }, h('span', { class: 'plus', 'aria-hidden': 'true', text: '+' }), h('span', { class: 'row-title', text: item.title }));
    buttons.push(b);
    return h('li', {}, b);
  }));

  return openPanel('Mi lista de hoy', [
    counter,
    h('div', { class: 'inline' }, input, h('button', { type: 'button', class: 'opt pri', onclick: addText }, 'Agregar')),
    candidates.length ? h('p', { class: 'f-label', text: 'De lo pendiente' }) : h('p', { class: 'why', text: 'No hay pendientes esperando. Escriba lo que hará hoy.' }),
    list,
  ]);
}
