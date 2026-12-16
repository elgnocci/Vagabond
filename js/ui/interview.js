// Entrevista del primer día: Andy pregunta de a una cosa. Sin IA, un formulario corto con lo mismo.
import { h } from './dom.js';
import { renderAndy } from './andy.js';
import { mountCapture } from './capture.js';
import { parseForm } from '../core/interview.js';
import { DEFAULT_SCHEDULE } from '../core/time.js';

const MIN_ANSWERS_TO_FINISH = 2;
const DAY_NAMES = [[1, 'Lu'], [2, 'Ma'], [3, 'Mi'], [4, 'Ju'], [5, 'Vi'], [6, 'Sá'], [0, 'Do']];

export function openInterview({ ai, voice, onFinish, onSkip }) {
  const andy = h('div', { class: 'andy mini' });
  const log = h('div', { class: 'iv-log', 'aria-live': 'polite' });
  const bar = h('div', { class: 'iv-bar' });
  const finishBtn = h('button', { type: 'button', class: 'chip', hidden: true }, 'Listo por ahora');
  const skipBtn = h('button', { type: 'button', class: 'chip ghost' }, 'Saltar');
  const root = h('div', { class: 'interview', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Conozcámonos' },
    h('div', { class: 'iv-head' }, andy, h('h2', { text: 'Conozcámonos' }), finishBtn, skipBtn),
    log,
    bar,
  );
  document.body.append(root);
  document.body.classList.add('locked');
  renderAndy(andy, 'feliz_de_verte');

  const close = () => {
    root.remove();
    document.body.classList.remove('locked');
  };
  const say = (who, text) => {
    const b = h('p', { class: `iv-msg ${who}`, text });
    log.append(b);
    b.scrollIntoView({ block: 'end', behavior: 'smooth' });
    return b;
  };
  const finish = (extracted) => {
    close();
    onFinish(extracted);
  };
  skipBtn.addEventListener('click', () => { close(); onSkip(); });

  // ---------- con Claude ----------
  const history = [];
  let lastExtracted = { areas: [], projects: [], schedule: {}, pending: [] };
  let answers = 0;
  let input = null;

  async function turn() {
    const thinking = say('from-andy thinking', 'Andy está pensando…');
    input?.setDisabled(true);
    const res = await ai.interviewTurn(history);
    thinking.remove();
    if (!res) {
      say('from-andy', 'Mi conexión con Claude está fallando. Sigamos con un formulario corto, si no le importa.');
      bar.replaceChildren();
      finishBtn.hidden = true;
      showForm(lastExtracted);
      return;
    }
    lastExtracted = res.extracted;
    history.push({ role: 'assistant', content: res.reply });
    say('from-andy', res.reply);
    if (res.done) {
      bar.replaceChildren(h('button', { type: 'button', class: 'opt pri wide', onclick: () => finish(lastExtracted) }, 'Ver mi tablero'));
      finishBtn.hidden = true;
      return;
    }
    input?.setDisabled(false);
    input?.focus();
  }

  if (ai) {
    input = mountCapture(bar, {
      voice, photo: false, id: 'iv-input', placeholder: 'Responda aquí', label: 'Respuesta para Andy',
      onSubmit: ({ text }) => {
        history.push({ role: 'user', content: text });
        say('from-me', text);
        answers += 1;
        finishBtn.hidden = answers < MIN_ANSWERS_TO_FINISH;
        turn();
      },
    });
    finishBtn.addEventListener('click', () => finish(lastExtracted));
    turn();
  } else {
    say('from-andy', 'Permítame conocerle un poco. Son cuatro preguntas; lo del trabajo, en términos generales basta.');
    showForm(lastExtracted);
  }

  // ---------- formulario de respaldo ----------
  function showForm(prefill) {
    const s = { ...DEFAULT_SCHEDULE, ...(prefill.schedule ?? {}) };
    const time = (name, label) => h('label', { class: 'f-time' }, h('span', { text: label }), h('input', { type: 'time', name, value: s[name] }));
    const days = DAY_NAMES.map(([n, l]) => h('label', { class: 'day' },
      h('input', { type: 'checkbox', name: 'workDays', value: String(n), checked: s.workDays.includes(n) }), h('span', { text: l })));
    const area = (name, label, hint, value) => h('label', { class: 'f-text' },
      h('span', { text: label }), h('small', { text: hint }), h('textarea', { name, rows: '3' }, value));
    const form = h('form', { class: 'iv-form' },
      h('fieldset', {}, h('legend', { text: '1. Su horario' }),
        h('div', { class: 'f-times' }, time('wake', 'Despierta'), time('workStart', 'Empieza a trabajar'), time('workEnd', 'Termina'), time('sleep', 'Se acuesta')),
        h('div', { class: 'days', role: 'group', 'aria-label': 'Días laborales' }, days)),
      area('areas', '2. Sus áreas de vida', 'Separadas por coma. Ej.: Casa, Salud, Trabajo', (prefill.areas ?? []).join(', ')),
      area('projects', '3. Proyectos en curso', 'Uno por línea, con su siguiente paso. Ej.: Huerto: comprar tierra', (prefill.projects ?? []).map((p) => (p.nextStep ? `${p.name}: ${p.nextStep}` : p.name)).join('\n')),
      area('pending', '4. Lo que tiene pendiente', 'Uno por línea. Yo me encargo de ordenarlo.', (prefill.pending ?? []).join('\n')),
      h('button', { type: 'submit', class: 'opt pri wide' }, 'Listo'),
    );
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      finish(parseForm({
        wake: fd.get('wake'), workStart: fd.get('workStart'), workEnd: fd.get('workEnd'), sleep: fd.get('sleep'),
        workDays: fd.getAll('workDays').map(Number),
        areas: fd.get('areas'), projects: fd.get('projects'), pending: fd.get('pending'),
      }));
    });
    log.append(form);
  }
}
