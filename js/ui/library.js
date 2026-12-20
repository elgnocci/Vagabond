// Biblioteca: buscar por palabras y recorrer áreas, proyectos, ideas, notas, destacadas y lo archivado.
import { h } from './dom.js';

const TYPE = { tarea: 'Tarea', idea: 'Idea', nota: 'Nota', evento: 'Evento', recordatorio: 'Recordatorio' };
const SHORT = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short' });

function libRow(item, { onOpen, onReactivate }) {
  const meta = [TYPE[item.type], item.area, item.project, item.doneAt ? 'Hecha' : null, item.archivedAt ? `Archivada ${SHORT.format(new Date(item.archivedAt))}` : null]
    .filter(Boolean).join(' · ');
  return h('li', { class: 'row' },
    h('button', { type: 'button', class: 'row-main', onclick: () => onOpen(item.id), 'aria-label': `${item.title}. Ver ficha` },
      h('span', { class: 'row-title', text: `${item.starred ? '⭐ ' : ''}${item.title}` }),
      h('span', { class: 'row-meta', text: meta })),
    item.archivedAt ? h('button', { type: 'button', class: 'chip', onclick: () => onReactivate(item.id) }, 'Reactivar') : null);
}

const openSecs = new Set(['Destacadas']); // qué secciones dejó abiertas el usuario (sobrevive al repintado)

function section(title, items, handlers, { empty = null, sub = null } = {}) {
  if (!items.length && !empty) return null;
  return h('details', { class: 'tile lib-sec wide', open: openSecs.has(title),
    ontoggle: (e) => { if (e.currentTarget.open) openSecs.add(title); else openSecs.delete(title); } },
    h('summary', {}, h('span', { class: 'k', text: title }), h('span', { class: 'count', text: String(items.length) })),
    sub ? h('p', { class: 'why', text: sub }) : null,
    items.length ? h('ul', { class: 'rows' }, items.slice(0, 60).map((i) => libRow(i, handlers))) : h('p', { class: 'why', text: empty }));
}

// state: {query, results|null, groups}; handlers: {onSearch, onOpen, onReactivate}
export function renderLibrary(el, state, handlers) {
  // El buscador se crea una vez: así no pierde el foco mientras se escribe.
  let search = el.querySelector('input.lib-search');
  let body = el.querySelector('.lib-body');
  if (!search) {
    search = h('input', { type: 'search', class: 'f-input lib-search', placeholder: 'Buscar en todo, también lo archivado', 'aria-label': 'Buscar en la biblioteca' });
    let t = null;
    search.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => handlers.onSearch(search.value), 150); });
    body = h('div', { class: 'lib-body bento' });
    el.replaceChildren(search, body);
  }
  if (search.value !== state.query && document.activeElement !== search) search.value = state.query;
  const out = [];
  if (state.query.trim()) {
    out.push(state.results.length
      ? h('ul', { class: 'tile rows wide lib-results' }, state.results.map((i) => libRow(i, handlers)))
      : h('p', { class: 'why', text: 'Nada con esas palabras. Pruebe con otras o pregúntele a Andy en el chat.' }));
  } else {
    const g = state.groups;
    out.push(
      section('Destacadas', g.starred, handlers, { empty: 'Marque con ⭐ lo que quiera tener a mano. Andy le traerá una cada día en «Resurge».' }),
      ...g.areas.map((a) => section(a.name, a.items, handlers, { empty: 'Nada todavía en esta área.' })),
      ...g.projects.map((p) => section(`Proyecto · ${p.name}`, p.items, handlers, { sub: p.nextStep ? `Siguiente paso: ${p.nextStep}` : null, empty: 'Sin cosas sueltas todavía.' })),
      section('Ideas', g.ideas, handlers),
      section('Notas', g.notes, handlers),
      section('Archivado', g.archived, handlers, { sub: 'Nada se borra: reactive lo que quiera recuperar.' }),
    );
  }
  body.replaceChildren(...out.filter(Boolean));
}
