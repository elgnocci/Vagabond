// Ficha de un ítem: lo que dijo el usuario y la versión de Andy, ambas editables; tipo, fecha y área de un toque;
// ⭐ y «Para hoy»; y las acciones de siempre (posponer, fijar, cambiar, archivar).
import { h } from './dom.js';
import { openPanel, openSheet } from './sheet.js';
import { TYPES } from '../core/items.js';

const TYPE_LABEL = { tarea: 'Tarea', idea: 'Idea', nota: 'Nota', evento: 'Evento', recordatorio: 'Recordatorio' };
const safeSrc = (u) => (typeof u === 'string' && (u.startsWith('/_blob/') || u.startsWith('https://')) ? u : null);

function chipGroup(label, options, value, onPick) {
  const buttons = options.map(([v, text]) => h('button', {
    type: 'button', class: 'chip sel', 'aria-pressed': String(v === value),
    onclick: (e) => {
      for (const b of e.currentTarget.parentElement.children) b.setAttribute('aria-pressed', 'false');
      e.currentTarget.setAttribute('aria-pressed', 'true');
      onPick(v);
    },
  }, text));
  return h('div', { class: 'f-group' }, h('span', { class: 'f-label', text: label }), h('div', { class: 'chip-row', role: 'group', 'aria-label': label }, buttons));
}

function toggle(text, on, onClick) {
  return h('button', { type: 'button', class: 'chip toggle', 'aria-pressed': String(on), onclick: onClick }, text);
}

// ctx: {handlers, pinned, swap, inDay, areas, dayFull}
export function openDetail(item, ctx) {
  const { handlers, areas = [] } = ctx;
  const draft = { type: item.type ?? 'nota', area: item.area ?? null, due: item.due ?? null, time: item.time ?? null };
  let close = () => {};
  const act = (fn) => async () => { close(); await fn(); };

  const title = h('input', { type: 'text', class: 'f-input', value: item.title ?? '', maxlength: '140', 'aria-label': 'Título' });
  const summary = h('textarea', { class: 'f-input', rows: '2', maxlength: '400', 'aria-label': 'Versión de Andy', placeholder: 'Sin detalle' });
  summary.value = item.summary ?? '';

  // Lo que dijo el usuario: se puede cambiar, pero pidiendo confirmación (es su registro).
  const originalText = item.original?.text ?? '';
  const origBox = h('div', { class: 'orig' });
  let origInput = null;
  const showOriginal = () => {
    origBox.replaceChildren(
      originalText ? h('p', { class: 'orig-text', text: originalText }) : h('p', { class: 'why', text: 'Sin texto: fue una foto.' }),
      h('button', { type: 'button', class: 'link', onclick: async () => {
        const ok = await openSheet({ title: '¿Cambiar lo que usted dijo?', message: 'Es su registro original. Andy no lo vuelve a ordenar solo.', options: [{ label: 'Sí, editar', value: true, primary: true }] });
        if (!ok) return;
        origInput = h('textarea', { class: 'f-input', rows: '3', maxlength: '2000', 'aria-label': 'Lo que usted dijo' });
        origInput.value = originalText;
        origBox.replaceChildren(origInput);
        origInput.focus();
      } }, 'Editar'));
  };
  showOriginal();
  const photos = (item.original?.imageUrls?.length ? item.original.imageUrls : [item.original?.imageUrl]).map(safeSrc).filter(Boolean);

  const date = h('input', { type: 'date', class: 'f-input', value: draft.due ?? '', 'aria-label': 'Fecha' });
  const time = h('input', { type: 'time', class: 'f-input', value: draft.time ?? '', 'aria-label': 'Hora' });
  const noDate = h('button', { type: 'button', class: 'chip', onclick: () => { date.value = ''; time.value = ''; } }, 'Sin fecha');

  const areaNames = [...new Set([...areas, item.area].filter(Boolean))];
  const typeChips = chipGroup('Tipo', TYPES.map((t) => [t, TYPE_LABEL[t]]), draft.type, (v) => { draft.type = v; });
  const areaChips = chipGroup('Área', [...areaNames.map((a) => [a, a]), [null, 'Ninguna']], draft.area, (v) => { draft.area = v; });

  const save = async () => {
    const due = date.value || null;
    const patch = {
      title: title.value.trim() || item.title,
      summary: summary.value.trim() || null,
      type: draft.type,
      area: draft.area,
      due,
      time: due && time.value ? time.value : null,
    };
    if (due !== (item.due ?? null) || patch.time !== (item.time ?? null)) patch.dueSource = due ? 'usuario' : null;
    if (origInput && origInput.value.trim() !== originalText) patch.original = { ...item.original, text: origInput.value.trim() };
    if (item.status === 'revisar') patch.status = 'clasificado';
    close();
    await handlers.edit(item.id, patch);
  };

  const archived = Boolean(item.archivedAt);
  const body = [
    item.status === 'revisar' && h('p', { class: 'note-inline', text: 'Andy tuvo dudas con esto. Corrija lo que haga falta y guarde.' }),
    h('div', { class: 'f-group' }, h('span', { class: 'f-label', text: 'Andy lo entendió así' }), title, summary),
    h('div', { class: 'f-group' }, h('span', { class: 'f-label', text: 'Lo que usted dijo' }), origBox,
      photos.length ? h('div', { class: 'thumbs' }, photos.map((src) => h('img', { src, alt: 'Foto de la captura' }))) : null),
    typeChips,
    h('div', { class: 'f-group' }, h('span', { class: 'f-label', text: 'Fecha' }), h('div', { class: 'date-row' }, date, time, noDate)),
    areaChips,
    h('div', { class: 'chip-row' },
      toggle(item.starred ? '⭐ Destacada' : '☆ Destacar', Boolean(item.starred), act(() => handlers.star(item.id))),
      archived ? null : toggle(ctx.inDay ? '✓ En mi lista de hoy' : '+ Para hoy', Boolean(ctx.inDay), act(() => handlers.toggleDay(item.id)))),
    h('button', { type: 'button', class: 'opt pri wide', onclick: save }, 'Guardar cambios'),
    h('div', { class: 'actions' }, archived
      ? [h('button', { type: 'button', class: 'opt', onclick: act(() => handlers.reactivate(item.id)) }, 'Reactivar')]
      : [
        item.doneAt ? null : h('button', { type: 'button', class: 'opt', onclick: act(() => handlers.done(item.id)) }, 'Hecho'),
        h('button', { type: 'button', class: 'opt', onclick: act(() => handlers.snooze(item.id)) }, 'Posponer…'),
        ctx.swap ? h('button', { type: 'button', class: 'opt', onclick: act(() => handlers.swap(item.id)) }, 'Cambiar por otra') : null,
        h('button', { type: 'button', class: 'opt', onclick: act(() => handlers.pin(item.id)) }, ctx.pinned ? 'Soltar del tablero' : 'Fijar en el tablero'),
        h('button', { type: 'button', class: 'opt danger', onclick: act(() => handlers.dismiss(item.id)) }, 'No me importa'),
      ]),
  ];
  close = openPanel(item.title || 'Captura', body);
  return close;
}
