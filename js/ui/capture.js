// Barra de entrada única: escribir, dictar o mandar una foto.
import { h } from './dom.js';

const SVG = 'http://www.w3.org/2000/svg';
function icon(paths) {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  for (const d of paths) {
    const p = document.createElementNS(SVG, 'path');
    p.setAttribute('d', d);
    s.append(p);
  }
  return s;
}
const MIC = ['M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z', 'M5 11a7 7 0 0 0 14 0', 'M12 18v3'];
const SEND = ['M5 12h13', 'M12 5l7 7-7 7'];
const CAM = ['M4 8h3l2-3h6l2 3h3v11H4z', 'M12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z'];

export function mountCapture(el, { onSubmit, voice, photo = true, id = 'capture', placeholder = 'Anote algo para Andy', label: labelText = 'Capturar o preguntar a Andy' }) {
  let base = ''; // texto escrito antes de dictar
  const input = h('input', { id, type: 'text', enterkeyhint: 'send', autocomplete: 'off', placeholder });
  const label = h('label', { for: id, class: 'sr', text: labelText });
  const file = h('input', { id: `${id}-photo`, type: 'file', accept: 'image/*', capture: 'environment', class: 'sr', tabindex: '-1' });
  const photoBtn = photo ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Foto', onclick: () => file.click() }, icon(CAM)) : null;
  const action = h('button', { type: 'button', class: 'main-btn', 'aria-label': 'Dictar' });

  const hasText = () => input.value.trim().length > 0;
  const refresh = () => {
    const sending = hasText() && !voice.listening;
    const mode = sending ? 'send' : voice.available ? 'mic' : 'send';
    if (action.dataset.mode !== mode) {
      action.dataset.mode = mode;
      action.replaceChildren(icon(mode === 'mic' ? MIC : SEND));
    }
    action.setAttribute('aria-label', voice.listening ? 'Dejar de dictar' : mode === 'mic' ? 'Dictar' : 'Guardar');
    action.disabled = mode === 'send' && !hasText();
    el.classList.toggle('listening', voice.listening);
  };

  const submit = (kind) => {
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    base = '';
    refresh();
    onSubmit({ kind, text });
  };

  let spoke = false;
  action.addEventListener('click', () => {
    if (voice.listening) {
      voice.stop().then(refresh);
      return;
    }
    if (action.dataset.mode === 'send') {
      submit(spoke ? 'voz' : 'texto');
      spoke = false;
      return;
    }
    base = input.value ? `${input.value.trim()} ` : '';
    voice.start({ // directo desde el clic
      onPartial: (t) => { input.value = base + t; },
      onFinal: (t) => { base = `${base}${t} `; input.value = base; spoke = true; },
      onState: () => refresh(),
      onDenied: () => refresh(),
    });
    refresh();
  });

  input.addEventListener('input', refresh);
  document.addEventListener('andy:voice', refresh); // el dictado llega después del primer pintado
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      submit(spoke ? 'voz' : 'texto');
      spoke = false;
    }
  });
  file.addEventListener('change', () => {
    const blob = file.files?.[0];
    file.value = '';
    if (!blob) return;
    const text = input.value.trim();
    input.value = '';
    refresh();
    onSubmit({ kind: 'foto', text, imageBlob: blob });
  });

  el.replaceChildren(h('div', { class: 'capture' }, label, input, photo ? file : null, photoBtn, action));
  refresh();
  return { refresh, focus: () => input.focus(), setDisabled: (v) => { input.disabled = v; action.disabled = v || action.disabled; if (!v) refresh(); } };
}
