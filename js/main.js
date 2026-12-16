// Arranque de Andy: pinta lo último conocido al instante, conecta guardado y Claude sin bloquear, y mantiene el tablero.
import { DEFAULT_SCHEDULE, momentOfDay, todayLocal, addDays } from './core/time.js';
import { complete, archive, snooze, isActive } from './core/items.js';
import { snoozeTargets } from './core/recurrence.js';
import { andyMood } from './core/mood.js';
import { collectBoardInputs, fallbackBoard, validateAiBoard, shouldRebuild } from './core/board.js';
import { recordCall, usageLevel, DEFAULT_LIMIT } from './core/usage.js';
import { createStore } from './platform/store.js';
import { createAi } from './platform/ai.js';
import { renderAndy } from './ui/andy.js';
import { renderBoard } from './ui/board.js';
import { openSheet } from './ui/sheet.js';
import { toast } from './ui/dom.js';
import { demoData } from './demo.js';

const LOAD_TIMEOUT_MS = 10000;
const MAX_PINNED = 2;
const CACHE_KEY = 'andy.cache.v1';
const DATE_FMT = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });

const $ = (id) => document.getElementById(id);
const app = {
  demo: location.hash === '#demo',
  store: null,
  ai: null,
  items: [],
  containers: [],
  profile: {},
  profileConfirmed: false,
  prevOpenAt: null,
  usage: null,
  board: null,
  fresh: false, // ya llegó una lectura que no es de caché
  lastEventAt: null,
  building: false,
};

const schedule = () => ({ ...DEFAULT_SCHEDULE, ...(app.profile.schedule ?? {}) });
const pinnedIds = () => app.profile.pinnedIds ?? [];
const byId = () => new Map(app.items.map((i) => [i.id, i]));

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((r) => setTimeout(() => r(null), ms))]);
}

function setStatus(text) {
  const el = $('status');
  el.hidden = !text;
  el.textContent = text ?? '';
}

// ---------- pintado ----------

function paint() {
  const now = new Date();
  document.documentElement.dataset.moment = momentOfDay(now, schedule());
  const date = DATE_FMT.format(now);
  $('today').textContent = date.charAt(0).toUpperCase() + date.slice(1);
  renderAndy($('andy'), andyMood({ now, items: app.items, lastOpenAt: app.prevOpenAt, schedule: schedule() }));
  if (app.board?.greeting) $('greeting').textContent = app.board.greeting;
  renderBoard($('board'), app.board, byId(), handlers, { now, pinnedIds: pinnedIds() });
}

function readCache() {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
    if (c?.board && Array.isArray(c.items)) {
      app.board = c.board;
      app.items = c.items;
    }
  } catch { /* sin caché local: se espera al guardado */ }
}

function writeCache() {
  if (app.demo || !app.board) return;
  try {
    const ids = new Set(app.board.cards.flatMap((c) => c.itemIds));
    localStorage.setItem(CACHE_KEY, JSON.stringify({ board: app.board, items: app.items.filter((i) => ids.has(i.id)) }));
  } catch { /* almacenamiento local no disponible */ }
}

// ---------- tablero ----------

async function ensureBoard({ force = false } = {}) {
  const now = new Date();
  if (app.building) return;
  if (!force && !shouldRebuild(app.board, { now, schedule: schedule(), lastEventAt: app.lastEventAt })) {
    paint();
    return;
  }
  app.building = true;
  try {
    const inputs = collectBoardInputs({ items: app.items, containers: app.containers, now, schedule: schedule(), pinnedIds: pinnedIds() });
    let board = null;
    if (app.ai && app.fresh) {
      const raw = await app.ai.composeBoard(inputs, { profileNotes: app.profile.notes ?? [] });
      board = validateAiBoard(raw, inputs);
    }
    app.board = board ?? fallbackBoard(inputs);
    paint();
    if (app.fresh && app.store) {
      await app.store.saveBoard(app.board).catch(() => {});
      writeCache();
    }
  } finally {
    app.building = false;
  }
}

// ---------- cambios a ítems ----------

async function saveItem(next) {
  app.items = app.items.map((i) => (i.id === next.id ? next : i));
  if (app.store) {
    try {
      await app.store.putItem(next);
    } catch {
      toast('No pude guardar el cambio. Revise la conexión.');
    }
  }
  writeCache();
}

async function saveProfile(patch) {
  app.profile = { ...app.profile, ...patch };
  if (app.store && app.profileConfirmed) await app.store.saveProfile(app.profile).catch(() => {});
}

const find = (id) => app.items.find((i) => i.id === id);

const handlers = {
  async done(id) {
    const item = find(id);
    if (!item) return;
    const next = complete(item, new Date());
    await new Promise((r) => setTimeout(r, 220)); // deja ver la salida
    await saveItem(next);
    toast(isActive(next) ? 'Hecho. Volverá cuando corresponda.' : 'Hecho. Bien llevado.');
    paint();
  },

  async snooze(id) {
    const item = find(id);
    if (!item) return;
    const now = new Date();
    const options = snoozeTargets(now, schedule()).map((t) => ({ label: t.label, value: { date: t.date, time: t.time ?? null } }));
    options.push({ label: 'Elegir fecha', date: true, value: { time: null } });
    const target = await openSheet({ title: 'Posponer hasta…', options });
    if (!target) return;
    await saveItem(snooze(item, target));
    toast('Pospuesto. Se lo recordaré.');
    paint();
  },

  async dismiss(id) {
    const item = find(id);
    if (!item) return;
    await saveItem(archive(item, new Date()));
    toast('Archivado. No se borró nada.');
    paint();
  },

  async pin(id) {
    const current = pinnedIds();
    let next;
    if (current.includes(id)) next = current.filter((x) => x !== id);
    else if (current.length >= MAX_PINNED) {
      toast('Ya hay 2 fijados. Suelte uno primero.');
      return;
    } else next = [...current, id];
    await saveProfile({ pinnedIds: next });
    app.lastEventAt = new Date().toISOString();
    await ensureBoard();
  },

  async swap(id) {
    const now = new Date();
    const card = app.board?.cards.find((c) => c.kind === 'principal' && c.itemIds.includes(id));
    if (!card) return;
    const onBoard = new Set(app.board.cards.flatMap((c) => c.itemIds));
    const inputs = collectBoardInputs({ items: app.items, containers: app.containers, now, schedule: schedule(), pinnedIds: pinnedIds() });
    const next = inputs.candidates.find((i) => !onBoard.has(i.id));
    if (!next) {
      toast('No hay otra tarea esperando. Esta es la que toca.');
      return;
    }
    card.itemIds = card.itemIds.map((x) => (x === id ? next.id : x));
    paint();
    if (app.store && app.fresh) await app.store.saveBoard(app.board).catch(() => {});
    writeCache();
  },

  async night(id, action) {
    const item = find(id);
    if (!item) return;
    if (action === 'manana') {
      await saveItem(snooze(item, { date: addDays(todayLocal(new Date()), 1), time: null }));
      toast('Para mañana, entonces.');
      paint();
    } else if (action === 'otro') await handlers.snooze(id);
    else await handlers.dismiss(id);
  },
};

// ---------- arranque ----------

async function startDemo() {
  const { items, containers } = demoData(new Date());
  app.items = items;
  app.containers = containers;
  app.fresh = false;
  setStatus('Datos de ejemplo: nada de esto se guarda.');
  const inputs = collectBoardInputs({ items, containers, now: new Date(), schedule: schedule(), pinnedIds: [] });
  app.board = fallbackBoard(inputs);
  paint();
  setInterval(paint, 60000);
}

async function start() {
  const claude = window.claude;
  if (!claude?.use) {
    setStatus('Abra esta página desde Claude para guardar sus cosas.');
    if (!app.board) await ensureBoard({ force: true });
    return;
  }

  const db = await withTimeout(claude.use('db'), LOAD_TIMEOUT_MS);
  if (!db) {
    setStatus('No pude conectar con el guardado. Muestro lo último que vi.');
    paint();
    return;
  }
  app.store = createStore(db);

  // Claude se conecta aparte: si tarda o no está, el tablero se arma con reglas.
  claude.use('sample').then((sample) => {
    if (!sample) return;
    app.ai = createAi({
      sample,
      getUsageLevel: () => usageLevel(app.usage, app.profile.usageLimit ?? DEFAULT_LIMIT, new Date()),
      onCall: () => {
        app.usage = recordCall(app.usage, new Date());
        app.store.saveUsage(app.usage).catch(() => {});
      },
    });
  });

  const profileRes = await withTimeout(app.store.getProfile().catch(() => null), LOAD_TIMEOUT_MS);
  if (profileRes?.confirmed) {
    app.profileConfirmed = true;
    app.profile = profileRes.profile ?? {};
    app.prevOpenAt = app.profile.lastOpenAt ?? null;
    await saveProfile({ lastOpenAt: new Date().toISOString() });
  } else if (profileRes?.profile) {
    app.profile = profileRes.profile;
  }

  app.usage = await withTimeout(app.store.getUsage().catch(() => null), LOAD_TIMEOUT_MS);
  const stored = await withTimeout(app.store.getBoard().catch(() => null), LOAD_TIMEOUT_MS);
  if (stored?.cards) app.board = stored;

  app.store.watchContainers((containers) => { app.containers = containers; });

  const timer = setTimeout(() => {
    if (!app.fresh) {
      setStatus('El guardado está lento. Le muestro lo que tengo.');
      ensureBoard();
    }
  }, LOAD_TIMEOUT_MS);

  app.store.watchItems((items, { fromCache }) => {
    app.items = items;
    if (!fromCache && !app.fresh) {
      app.fresh = true;
      clearTimeout(timer);
      setStatus(null);
    }
    if (app.fresh) ensureBoard();
    else paint();
  });

  setInterval(() => ensureBoard(), 60000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') ensureBoard();
  });
}

readCache();
paint();
if (app.demo) startDemo();
else start().catch(() => setStatus('Algo falló al arrancar. Recargue la página.'));
