// Ajustes: horario, uso del mes y tope, áreas y proyectos, y maquetas del widget y la notificación fija.
import { h, toast } from './dom.js';
import { openPanel } from './sheet.js';
import { renderAndy } from './andy.js';
import { DEFAULT_SCHEDULE } from '../core/time.js';
import { DEFAULT_LIMIT, usageLevel } from '../core/usage.js';

const DAY_NAMES = [[1, 'Lu'], [2, 'Ma'], [3, 'Mi'], [4, 'Ju'], [5, 'Vi'], [6, 'Sá'], [0, 'Do']];
const HHMM = /^\d{2}:\d{2}$/;

export function topThree(board, itemsById) {
  const card = board?.cards.find((c) => c.kind === 'principal');
  return (card?.itemIds ?? []).map((id) => itemsById.get(id)).filter((i) => i && !i.doneAt && !i.archivedAt).slice(0, 3);
}

export function openSettings({ profile, usage, now, containers, board, itemsById, actions }) {
  const s = { ...DEFAULT_SCHEDULE, ...(profile.schedule ?? {}) };
  const limit = profile.usageLimit ?? DEFAULT_LIMIT;
  const calls = usage && usage.month === `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}` ? usage.calls : 0;
  const level = usageLevel(usage, limit, now);

  // Horario
  const time = (name, label) => h('label', { class: 'f-time' }, h('span', { text: label }), h('input', { type: 'time', name, value: s[name], required: true }));
  const days = DAY_NAMES.map(([n, l]) => h('label', { class: 'day' },
    h('input', { type: 'checkbox', name: 'workDays', value: String(n), checked: s.workDays.includes(n) }), h('span', { text: l })));
  const scheduleForm = h('form', { class: 'set-block' },
    h('h3', { text: 'Horario' }),
    h('p', { class: 'why', text: 'Define la mañana, la jornada laboral y la noche del tablero.' }),
    h('div', { class: 'f-times' }, time('wake', 'Despierta'), time('workStart', 'Empieza a trabajar'), time('workEnd', 'Termina'), time('sleep', 'Se acuesta')),
    h('div', { class: 'days', role: 'group', 'aria-label': 'Días laborales' }, days),
    h('button', { type: 'submit', class: 'opt pri wide' }, 'Guardar horario'),
  );
  scheduleForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(scheduleForm);
    const next = {};
    for (const k of ['wake', 'workStart', 'workEnd', 'sleep']) next[k] = fd.get(k);
    if (!Object.values(next).every((v) => HHMM.test(v))) return toast('Revise las horas, por favor.');
    if (!(next.wake < next.workStart && next.workStart < next.workEnd && next.workEnd < next.sleep)) {
      return toast('Las horas deben ir en orden: despertar, trabajo, salida, dormir.');
    }
    next.workDays = fd.getAll('workDays').map(Number).sort();
    actions.saveSchedule(next);
  });

  // Uso
  const pct = Math.min(100, Math.round((calls / limit) * 100));
  const limitInput = h('input', { type: 'number', min: '50', max: '5000', step: '50', value: String(limit), inputmode: 'numeric', 'aria-label': 'Tope mensual de consultas' });
  const usageBlock = h('div', { class: 'set-block' },
    h('h3', { text: 'Uso de Claude este mes' }),
    h('p', { class: 'usage-big', text: `${calls} de ${limit} consultas` }),
    h('div', { class: `meter lvl-${level}`, role: 'img', 'aria-label': `${pct} % del tope` }, h('span', { style: `width:${pct}%` })),
    h('p', { class: 'why', text: level === 'ahorro' ? 'Modo ahorro: uso el modelo más rápido hasta fin de mes. Nada deja de funcionar.'
      : level === 'aviso' ? 'Van en el 80 %. Al llegar al tope paso a modo ahorro.'
        : 'Cada orden de capturas, tablero o turno de entrevista cuenta como una consulta.' }),
    h('div', { class: 'inline' }, h('label', { class: 'f-time grow' }, h('span', { text: 'Tope mensual' }), limitInput),
      h('button', { type: 'button', class: 'opt', onclick: () => {
        const n = Number(limitInput.value);
        if (!Number.isInteger(n) || n < 50 || n > 5000) return toast('Elija un número entre 50 y 5000.');
        actions.saveLimit(n);
      } }, 'Guardar')),
  );

  // Áreas y proyectos
  const live = containers.filter((c) => !c.archivedAt).sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  const contBlock = h('div', { class: 'set-block' },
    h('h3', { text: 'Áreas y proyectos' }),
    live.length ? h('ul', { class: 'rows' }, live.map((c) => h('li', { class: 'arow' },
      h('div', { class: 'row-main static' },
        h('span', { class: 'row-title', text: c.name }),
        h('span', { class: 'row-meta', text: c.kind === 'area' ? 'Área' : `Proyecto${c.nextStep ? ` · ${c.nextStep}` : ''}` })),
      h('button', { type: 'button', class: 'chip', onclick: (e) => { e.currentTarget.closest('li').remove(); actions.archiveContainer(c.id); } }, 'Quitar'),
    ))) : h('p', { class: 'why', text: 'Todavía no hay áreas ni proyectos.' }),
    h('button', { type: 'button', class: 'opt wide', onclick: () => actions.redoInterview() }, 'Volver a conversar con Andy'),
  );

  // Maquetas
  const top = topThree(board, itemsById);
  const mini = h('div', { class: 'andy wmini' });
  renderAndy(mini, 'contento');
  const lines = top.length ? top.map((i, n) => h('li', { text: `${n + 1}. ${i.title}` })) : [h('li', { text: 'Nada urgente. Día tranquilo.' })];
  const widget = h('div', { class: 'widget' }, mini, h('div', {}, h('p', { class: 'w-title', text: 'Lo principal hoy' }), h('ol', {}, lines)));
  const notif = h('div', { class: 'notif' },
    h('p', { class: 'n-app', text: 'Andy · ahora' }),
    h('p', { class: 'n-title', text: 'Lo principal hoy' }),
    h('p', { class: 'n-body', text: top.length ? top.map((i) => i.title).join(' · ') : 'Nada urgente por hoy.' }),
    h('div', { class: 'n-actions' }, h('span', { text: 'Hecho el 1' }), h('span', { text: 'Abrir' })),
  );
  const mockBlock = h('div', { class: 'set-block' },
    h('h3', { text: 'Widget y notificación fija' }),
    h('p', { class: 'why', text: 'Así se verán en el teléfono cuando Andy sea app nativa. Aquí solo son una vista previa.' }),
    widget, notif,
  );

  return openPanel('Ajustes', [usageBlock, scheduleForm, contBlock, mockBlock]);
}
