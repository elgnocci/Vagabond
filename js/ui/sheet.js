// Hoja inferior propia (alert/confirm están bloqueados en el visor).
import { h } from './dom.js';
import { todayLocal } from '../core/time.js';

// options: [{label, value, primary?, danger?}] o {label, value, date:true} para elegir fecha.
export function openSheet({ title, message = null, options }) {
  return new Promise((resolve) => {
    const opener = document.activeElement;
    let done = false;
    const close = (value) => {
      if (done) return;
      done = true;
      document.removeEventListener('keydown', onKey);
      scrim.classList.remove('open');
      setTimeout(() => scrim.remove(), 180);
      opener?.focus?.();
      resolve(value);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(null); };

    const rows = options.map((o) => {
      if (!o.date) {
        return h('button', { class: `opt${o.primary ? ' pri' : ''}${o.danger ? ' danger' : ''}`, type: 'button', onclick: () => close(o.value) }, o.label);
      }
      const input = h('input', { type: 'date', min: todayLocal(new Date()), 'aria-label': o.label });
      const ok = h('button', { class: 'opt pri', type: 'button', onclick: () => input.value && close({ ...o.value, date: input.value }) }, 'Listo');
      return h('div', { class: 'opt-date' }, h('span', { text: o.label }), input, ok);
    });

    const panel = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'grab', 'aria-hidden': 'true' }),
      h('h2', { text: title }),
      message && h('p', { class: 'msg', text: message }),
      ...rows,
      h('button', { class: 'opt ghost', type: 'button', onclick: () => close(null) }, 'Cancelar'),
    );
    const scrim = h('div', { class: 'scrim', onclick: (e) => { if (e.target === scrim) close(null); } }, panel);
    document.body.append(scrim);
    document.addEventListener('keydown', onKey);
    requestAnimationFrame(() => {
      scrim.classList.add('open');
      panel.querySelector('button')?.focus();
    });
  });
}

// Panel alto con título y cerrar (agenda, ajustes). Devuelve la función que lo cierra.
export function openPanel(title, body, opener = document.activeElement, { onClose = null } = {}) {
  let closeFn;
  const panel = h('div', { class: 'sheet tall', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'panel-head' }, h('h2', { text: title }), h('button', { class: 'opt ghost', type: 'button', onclick: () => closeFn() }, 'Cerrar')),
    h('div', { class: 'panel-body' }, ...body),
  );
  const scrim = h('div', { class: 'scrim', onclick: (e) => { if (e.target === scrim) closeFn(); } }, panel);
  const onKey = (e) => { if (e.key === 'Escape') closeFn(); };
  closeFn = () => {
    document.removeEventListener('keydown', onKey);
    scrim.classList.remove('open');
    setTimeout(() => scrim.remove(), 180);
    opener?.focus?.();
    onClose?.();
  };
  document.body.append(scrim);
  document.addEventListener('keydown', onKey);
  requestAnimationFrame(() => { scrim.classList.add('open'); panel.querySelector('button')?.focus(); });
  return closeFn;
}
