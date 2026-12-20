// Datos de ejemplo para #demo: solo en memoria, nunca se guardan.
import { todayLocal, addDays } from './core/time.js';

export function demoData(now) {
  const t = todayLocal(now);
  let n = 0;
  const it = (o) => ({
    id: `demo-${++n}`, createdAt: new Date(now.getTime() - n * 86400000).toISOString(), status: 'clasificado', type: 'tarea',
    original: { kind: 'texto', text: o.title, imageUrl: null }, summary: null, tags: [], area: null, project: null, parentId: null,
    due: null, time: null, dueSource: null, importance: 'normal', repeat: null, doneAt: null, snoozedUntil: null, archivedAt: null, pinned: false, ...o,
  });
  const items = [
    it({ title: 'Pagar la cuenta de la luz', due: t, importance: 'importante', area: 'Casa' }),
    it({ title: 'Renovar el seguro del auto', due: addDays(t, -1), type: 'recordatorio', area: 'Casa' }),
    it({ title: 'Preparar la presentación', due: addDays(t, 2), area: 'Trabajo' }),
    it({ title: 'Llamar al veterinario por la vacuna de Andy', area: 'Casa' }),
    it({ title: 'Revisar el informe mensual', area: 'Trabajo' }),
    it({ title: 'Reunión de equipo', type: 'evento', due: t, time: '10:00', area: 'Trabajo' }),
    it({ title: 'Comprar tierra para el huerto', project: 'Huerto' }),
    it({ title: 'Algo sobre el cumpleaños de la Cata', status: 'revisar', type: 'nota' }),
    it({ title: 'Sacar a pasear a Andy', doneAt: new Date(now.getTime() - 3600000).toISOString() }),
    it({ title: 'Regalo de la Cata: un libro de cocina', type: 'nota', summary: 'Antes del 20 de diciembre', starred: true }),
    it({ title: 'Idea: un rincón de lectura en el living', type: 'idea', area: 'Casa' }),
  ];
  const containers = [{ id: 'demo-p1', kind: 'proyecto', name: 'Huerto', nextStep: 'Comprar tierra para el huerto', archivedAt: null }];
  const dayList = {
    day: t,
    entries: [{ id: 'demo-1', carried: false }, { id: 'demo-2', carried: true }, { id: 'demo-9', carried: false }, { id: 'demo-4', carried: false }],
    doneIds: [],
    history: { [addDays(t, -1)]: { done: 3, size: 4 }, [addDays(t, -2)]: { done: 4, size: 5 } },
    remindedDay: null,
  };
  return { items, containers, dayList };
}
