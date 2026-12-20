// Ajustes: uso del mes y tope, horario, mosaicos visibles, áreas y proyectos, y respaldo.
import { h, toast } from './dom.js';
import { openPanel } from './sheet.js';
import { DEFAULT_SCHEDULE } from '../core/time.js';
import { DEFAULT_LIMIT, usageLevel } from '../core/usage.js';
import { DEFAULT_REMINDERS, REMIND_AT, NIGHT_AT, PLAN_FROM } from '../core/daylist.js';

const DAY_NAMES = [[1, 'Lu'], [2, 'Ma'], [3, 'Mi'], [4, 'Ju'], [5, 'Vi'], [6, 'Sá'], [0, 'Do']];
const HHMM = /^\d{2}:\d{2}$/;
export const TILES = [['proximo', 'Próximo'], ['contadores', 'Contadores'], ['resurge', 'Resurge'], ['recordatorios', 'Recordatorios'], ['agenda', 'Agenda'], ['proyecto', 'Proyecto']];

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

  // Mosaicos del tablero
  const hidden = new Set(profile.hiddenTiles ?? []);
  const tilesBlock = h('div', { class: 'set-block' },
    h('h3', { text: 'Mosaicos del tablero' }),
    h('p', { class: 'why', text: 'Apague los que no use. Andy, la fecha, su lista y lo principal siempre se muestran.' }),
    h('div', { class: 'chip-row' }, TILES.map(([key, label]) => h('button', {
      type: 'button', class: 'chip toggle', 'aria-pressed': String(!hidden.has(key)),
      onclick: (e) => {
        const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
        e.currentTarget.setAttribute('aria-pressed', String(on));
        if (on) hidden.delete(key); else hidden.add(key);
        actions.saveTiles([...hidden]);
      },
    }, label))));

  // Recordatorios de la lista: los dos son opcionales.
  const rem = { ...DEFAULT_REMINDERS, ...(profile.reminders ?? {}) };
  const remBlock = h('div', { class: 'set-block' },
    h('h3', { text: 'Recordatorios de la lista' }),
    h('p', { class: 'why', text: `Desde las ${PLAN_FROM} puede armar la lista de mañana. Andy avisa en el chat solo en días laborales; apague los que no quiera.` }),
    h('div', { class: 'chip-row' }, [
      ['night', `Noche, ${NIGHT_AT}: armar la de mañana`],
      ['morning', `Mañana, ${REMIND_AT}: si la lista está vacía`],
    ].map(([key, label]) => h('button', {
      type: 'button', class: 'chip toggle', 'aria-pressed': String(rem[key] !== false),
      onclick: (e) => {
        const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
        e.currentTarget.setAttribute('aria-pressed', String(on));
        rem[key] = on;
        actions.saveReminders({ morning: rem.morning, night: rem.night });
      },
    }, label))));

  // Respaldo
  const backupBlock = h('div', { class: 'set-block' },
    h('h3', { text: 'Respaldo' }),
    h('p', { class: 'why', text: 'Copia todo (capturas, áreas, proyectos, su lista y el chat) como texto. Péguelo donde quiera guardarlo.' }),
    h('button', { type: 'button', class: 'opt wide', onclick: async (e) => {
      const text = actions.backupText();
      const box = e.currentTarget.parentElement;
      try {
        await navigator.clipboard.writeText(text);
        toast('Respaldo copiado. Péguelo en una nota o un correo.');
      } catch {
        // Si el portapapeles está bloqueado, se muestra el texto para copiarlo a mano.
        box.querySelector('textarea')?.remove();
        const area = h('textarea', { class: 'f-input', rows: '6', readonly: true, 'aria-label': 'Respaldo' });
        area.value = text;
        box.append(area);
        area.select();
        toast('Seleccioné el respaldo: cópielo con el menú del teléfono.');
      }
    } }, 'Copiar respaldo'));

  return openPanel('Ajustes', [usageBlock, scheduleForm, remBlock, tilesBlock, contBlock, backupBlock]);
}
