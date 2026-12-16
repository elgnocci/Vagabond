// Agenda propia: hoy y los próximos 7 días, agrupados por día; lo sin fecha al final.
import { h } from './dom.js';
import { openPanel } from './sheet.js';
import { agendaGroups } from '../core/agenda.js';

const TYPE_LABEL = { tarea: 'Tarea', idea: 'Idea', nota: 'Nota', evento: 'Evento', recordatorio: 'Recordatorio' };

export function openAgenda({ items, now, onDone, onOpen }) {
  const opener = document.activeElement;
  const { groups, undated, notes } = agendaGroups(items, now);
  const row = (i) => {
    const time = i.snoozedUntil?.time ?? i.time;
    return h('li', { class: 'arow' },
      h('span', { class: 'atime', text: time ?? '' }),
      h('button', { class: 'row-main', type: 'button', onclick: () => onOpen(i.id) },
        h('span', { class: 'row-title', text: i.title }),
        h('span', { class: 'row-meta', text: [TYPE_LABEL[i.type], i.area, i.status === 'revisar' ? 'por revisar' : null].filter(Boolean).join(' · ') }),
      ),
      i.type === 'evento' || i.type === 'nota' || i.type === 'idea' ? null
        : h('button', { class: 'check small', type: 'button', 'aria-label': `Hecho: ${i.title}`, onclick: (e) => { e.currentTarget.closest('li').remove(); onDone(i.id); } }, '✓'),
    );
  };
  const section = (label, list, cls = '') => h('section', { class: `aday ${cls}` }, h('h3', { text: label }), h('ul', { class: 'rows' }, list.map(row)));

  const body = [
    groups.length ? groups.map((g) => section(g.label, g.items, g.key === 'late' ? 'late' : '')) : h('p', { class: 'why', text: 'Nada con fecha esta semana. Una semana despejada, qué lujo.' }),
    undated.length ? h('details', { class: 'more' }, h('summary', { text: `Sin fecha (${undated.length})` }), h('ul', { class: 'rows' }, undated.map(row))) : null,
    notes.length ? h('details', { class: 'more' }, h('summary', { text: `Notas e ideas (${notes.length})` }), h('ul', { class: 'rows' }, notes.map(row))) : null,
  ];

  return openPanel('Agenda', body, opener);
}
