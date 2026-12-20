// Barra de entrada única: escribir, dictar o adjuntar hasta 3 fotos (galería o cámara) con texto opcional.
import { h, toast } from './dom.js';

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
const CLIP = ['M20 11.5l-8 8a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7L9.7 17.2a1.7 1.7 0 0 1-2.4-2.4L15 7'];
export const MAX_PHOTOS = 3;

export function mountCapture(el, { onSubmit, voice, photo = true, id = 'capture', placeholder = 'Anote algo para Andy', label: labelText = 'Capturar o preguntar a Andy' }) {
  let base = ''; // texto escrito antes de dictar
  const input = h('input', { id, type: 'text', enterkeyhint: 'send', autocomplete: 'off', placeholder });
  const label = h('label', { for: id, class: 'sr', text: labelText });
  // Sin «capture»: así Android ofrece galería y cámara.
  const file = h('input', { id: `${id}-photo`, type: 'file', accept: 'image/*', multiple: true, class: 'sr', tabindex: '-1' });
  const photoBtn = photo ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Adjuntar fotos', onclick: () => file.click() }, icon(CLIP)) : null;
  const action = h('button', { type: 'button', class: 'main-btn', 'aria-label': 'Dictar' });
  let photos = []; // [{blob, url}]
  const strip = h('div', { class: 'thumbs pending', hidden: true });
  const paintStrip = () => {
    strip.hidden = !photos.length;
    strip.replaceChildren(...photos.map((p, n) => h('div', { class: 'thumb' },
      h('img', { src: p.url, alt: `Foto ${n + 1}` }),
      h('button', { type: 'button', class: 'thumb-x', 'aria-label': `Quitar foto ${n + 1}`, onclick: () => {
        URL.revokeObjectURL(p.url);
        photos = photos.filter((x) => x !== p);
        paintStrip();
        refresh();
      } }, '✕'))));
    if (photoBtn) photoBtn.disabled = photos.length >= MAX_PHOTOS;
  };

  const hasText = () => input.value.trim().length > 0 || photos.length > 0;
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
    if (!text && !photos.length) return;
    const images = photos.map((p) => p.blob);
    for (const p of photos) URL.revokeObjectURL(p.url);
    photos = [];
    paintStrip();
    input.value = '';
    base = '';
    refresh();
    onSubmit(images.length ? { kind: 'foto', text, images } : { kind, text });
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
    const picked = [...(file.files ?? [])].filter((f) => f.type.startsWith('image/'));
    file.value = '';
    const room = MAX_PHOTOS - photos.length;
    if (picked.length > room) toast(`Hasta ${MAX_PHOTOS} fotos por mensaje.`);
    photos = [...photos, ...picked.slice(0, Math.max(0, room)).map((blob) => ({ blob, url: URL.createObjectURL(blob) }))];
    paintStrip();
    refresh();
    input.focus();
  });

  el.replaceChildren(strip, h('div', { class: 'capture' }, label, input, photo ? file : null, photoBtn, action));
  refresh();
  return { refresh, focus: () => input.focus(), setDisabled: (v) => { input.disabled = v; action.disabled = v || action.disabled; if (!v) refresh(); } };
}
