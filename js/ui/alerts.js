// Avisos dentro de la app. Lo importante insiste cada 60 s hasta Hecho o Posponer.
import { h } from './dom.js';

const SEEN_KEY = 'andy.alerted.v1';
const REPEAT_MS = 60000;

const keyOf = (i) => {
  const at = i.snoozedUntil ?? { date: i.due, time: i.time };
  return `${i.id}@${at.date}T${at.time}`;
};

function loadSeen() {
  try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]')); } catch { return new Set(); }
}
function saveSeen(seen) {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-200))); } catch { /* sin almacenamiento */ }
}

export function createAlerts({ onDone, onSnooze }) {
  const seen = loadSeen();
  const insistAt = new Map(); // key -> próxima vez que vuelve a aparecer
  let current = null;
  const host = h('div', { id: 'alerts', 'aria-live': 'assertive' });
  document.body.append(host);

  const close = () => {
    current = null;
    host.replaceChildren();
  };

  function show(item, { insistent }) {
    const key = keyOf(item);
    current = key;
    const resolve = (fn) => () => {
      seen.add(key);
      saveSeen(seen);
      insistAt.delete(key);
      close();
      fn?.(item.id);
    };
    const later = () => { // solo cierra: si es importante volverá en 60 s
      if (!insistent) { seen.add(key); saveSeen(seen); }
      else insistAt.set(key, Date.now() + REPEAT_MS);
      close();
    };
    const at = item.snoozedUntil?.time ?? item.time;
    host.replaceChildren(h('div', { class: `alert${insistent ? ' insistent' : ''}`, role: 'alert' },
      h('p', { class: 'alert-time', text: insistent ? `Importante · ${at}` : `Ahora · ${at}` }),
      h('p', { class: 'alert-title', text: item.title }),
      h('div', { class: 'alert-actions' },
        h('button', { type: 'button', class: 'chip pri', onclick: resolve(onDone) }, 'Hecho'),
        h('button', { type: 'button', class: 'chip', onclick: resolve(onSnooze) }, 'Posponer'),
        h('button', { type: 'button', class: 'chip ghost', onclick: later }, insistent ? 'En un rato' : 'Entendido'),
      ),
    ));
  }

  // Muestra el primero que toca. Devuelve true si hubo uno nuevo (para rearmar el tablero).
  function check(dueItems) {
    if (current) return false;
    const now = Date.now();
    for (const item of dueItems) {
      const key = keyOf(item);
      const insistent = item.importance === 'importante';
      if (seen.has(key)) continue;
      if (insistAt.has(key) && insistAt.get(key) > now) continue;
      const fresh = !insistAt.has(key);
      show(item, { insistent });
      return fresh;
    }
    return false;
  }

  return { check, dismiss: close };
}
