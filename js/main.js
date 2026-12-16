// Arranque de Andy: pinta lo último conocido al instante, conecta guardado y Claude sin bloquear, y mantiene el tablero.
import { DEFAULT_SCHEDULE, momentOfDay, todayLocal, addDays } from './core/time.js';
import { complete, archive, snooze, isActive, newCapture } from './core/items.js';
import { enqueue, drainQueue, QUEUE_KEY } from './core/queue.js';
import { snoozeTargets } from './core/recurrence.js';
import { andyMood } from './core/mood.js';
import { collectBoardInputs, fallbackBoard, validateAiBoard, shouldRebuild } from './core/board.js';
import { recordCall, usageLevel, DEFAULT_LIMIT } from './core/usage.js';
import { createStore } from './platform/store.js';
import { createAi } from './platform/ai.js';
import { renderAndy, wagAndy } from './ui/andy.js';
import { mountCapture } from './ui/capture.js';
import { createVoice } from './platform/voice.js';
import { uploadPhoto, loadImage } from './platform/photos.js';
import { renderBoard, dueLabel, itemMenu } from './ui/board.js';
import { createAlerts } from './ui/alerts.js';
import { openAgenda } from './ui/agenda.js';
import { openSettings } from './ui/settings.js';
import { dueAlerts } from './core/board.js';
import { openSheet } from './ui/sheet.js';
import { toast } from './ui/dom.js';
import { demoData } from './demo.js';
import { openInterview } from './ui/interview.js';
import { applyInterview } from './core/interview.js';

const LOAD_TIMEOUT_MS = 10000;
const DRAIN_DELAY_MS = 20000;
const MAX_PINNED = 2;
const CACHE_KEY = 'andy.cache.v1';
const DATE_FMT = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });

const $ = (id) => document.getElementById(id);
const app = {
  demo: location.hash.startsWith('#demo'),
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
  buildStartedAt: '',
  rebuildAfter: false,
  voice: createVoice(null),
  assets: null,
  queue: [],
  draining: false,
  drainTimer: null,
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
  paintUsage(now);
  renderBoard($('board'), app.board, byId(), handlers, { now, pinnedIds: pinnedIds() });
}

const USAGE_NOTES = {
  aviso: 'Me permito advertirle que vamos en el 80 % de las consultas del mes. Todo sigue igual; al llegar al tope pasaré a modo ahorro.',
  ahorro: 'Modo ahorro: llegamos al tope de consultas del mes. Sigo trabajando, con respuestas más breves, hasta que empiece el mes nuevo.',
};

function paintUsage(now) {
  const level = usageLevel(app.usage, app.profile.usageLimit ?? DEFAULT_LIMIT, now);
  const el = $('usage-note');
  el.hidden = !USAGE_NOTES[level];
  el.textContent = USAGE_NOTES[level] ?? '';
  el.className = `usage-note ${level}`;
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
  if (app.building) {
    // Llegó algo nuevo mientras se armaba: se vuelve a armar al terminar, una vez.
    if (force || (app.lastEventAt && app.lastEventAt > app.buildStartedAt)) app.rebuildAfter = true;
    return;
  }
  if (!force && !shouldRebuild(app.board, { now, schedule: schedule(), lastEventAt: app.lastEventAt })) {
    paint();
    return;
  }
  app.building = true;
  app.buildStartedAt = now.toISOString();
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
  if (app.rebuildAfter) {
    app.rebuildAfter = false;
    await ensureBoard({ force: true });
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

  clearDate: (id) => clearAutoDate(id),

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

// ---------- captura y clasificación ----------

function loadQueue() {
  try {
    const q = JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]');
    app.queue = Array.isArray(q) ? q : [];
  } catch { app.queue = []; }
}

function persistQueue() {
  try { localStorage.setItem(QUEUE_KEY, JSON.stringify(app.queue)); } catch { /* sin almacenamiento local */ }
}

function upsertLocal(list) {
  const ids = new Set(list.map((i) => i.id));
  app.items = [...app.items.filter((i) => !ids.has(i.id)), ...list];
}

async function capture({ kind, text, imageBlob }) {
  let imageUrl = null;
  if (imageBlob) {
    if (!app.assets) {
      toast('No puedo guardar fotos aquí. Escríbalo, por favor.');
      return;
    }
    toast('Subiendo la foto…');
    imageUrl = await uploadPhoto(app.assets, imageBlob);
    if (!imageUrl) {
      toast('No pude subir la foto. Inténtelo de nuevo en un momento.');
      return;
    }
  }
  const item = newCapture({ kind, text, imageUrl }, new Date());
  upsertLocal([item]);
  wagAndy($('andy'));
  if (app.demo) {
    toast('Guardado (ejemplo: no se guarda de verdad).');
    return;
  }
  app.queue = enqueue(app.queue, item);
  persistQueue();
  try {
    await app.store?.putItem(item);
    toast('Guardado.');
  } catch {
    toast('Guardado en este equipo. Lo subo cuando vuelva la conexión.');
  }
  scheduleDrain(DRAIN_DELAY_MS);
}

function scheduleDrain(ms) {
  clearTimeout(app.drainTimer);
  app.drainTimer = setTimeout(drain, ms);
}

function classifyContext() {
  const areas = new Set(app.containers.filter((c) => c.kind === 'area' && !c.archivedAt).map((c) => c.name));
  for (const i of app.items) if (i.area) areas.add(i.area);
  const projects = app.containers.filter((c) => c.kind === 'proyecto' && !c.archivedAt).map((c) => c.name);
  return { areas: [...areas].slice(0, 20), projects, today: todayLocal(new Date()) };
}

async function drain() {
  if (app.draining || !app.ai || !app.store || !app.fresh) return;
  // También lo pendiente que quedó guardado sin clasificar (otro equipo, app cerrada).
  for (const i of app.items) {
    if (i.status === 'pendiente' && isActive(i) && !app.queue.some((q) => q.id === i.id)) app.queue = enqueue(app.queue, i);
  }
  if (!app.queue.length) return;
  app.draining = true;
  try {
    const today = todayLocal(new Date());
    let urgent = false;
    let dated = null;
    app.queue = await drainQueue(app.queue, {
      classifyBatch: (items) => app.ai.classifyBatch(items, classifyContext()),
      save: (pieces) => app.store.putItems(pieces),
      onClassified: (_item, pieces) => {
        upsertLocal(pieces);
        for (const p of pieces) {
          if (p.importance === 'importante' || p.due === today) urgent = true;
          if (p.dueSource === 'auto') dated = p;
        }
      },
    });
    persistQueue();
    if (dated) {
      const p = dated;
      toast(`«${p.title}»: ${dueLabel(p, new Date()).toLowerCase()}.`, { action: { label: 'Quitar fecha', onClick: () => clearAutoDate(p.id) } });
    }
    if (urgent) app.lastEventAt = new Date().toISOString();
    await ensureBoard();
  } finally {
    app.draining = false;
  }
}

async function clearAutoDate(id) {
  const item = find(id);
  if (!item) return;
  await saveItem({ ...item, due: null, time: null, dueSource: null, repeat: null });
  toast('Fecha quitada.');
  paint();
}

// ---------- entrevista ----------

const voiceDelegate = { // delega en el dictado real cuando llegue
  get available() { return app.voice.available; },
  get listening() { return app.voice.listening; },
  start: (o) => app.voice.start(o),
  stop: () => app.voice.stop(),
};

function startInterview() {
  openInterview({
    ai: app.demo ? null : app.ai,
    voice: voiceDelegate,
    onFinish: (extracted) => finishInterview(extracted, { skipped: false }).catch(() => toast('No pude guardar todo. Inténtelo de nuevo en Ajustes.')),
    onSkip: () => finishInterview({}, { skipped: true }).catch(() => {}),
  });
}

async function finishInterview(extracted, { skipped }) {
  const now = new Date();
  const { containers, schedule, captures } = applyInterview(extracted, { now, existing: app.containers });
  if (app.demo) {
    toast(`Ejemplo: ${containers.length} áreas y proyectos, ${captures.length} pendientes.`);
    return;
  }
  for (const c of containers) await app.store.putContainer(c);
  app.containers = [...app.containers, ...containers];
  await saveProfile({ schedule, interviewDone: true, interviewSkipped: skipped });
  for (const item of captures) {
    upsertLocal([item]);
    app.queue = enqueue(app.queue, item);
    await app.store.putItem(item).catch(() => {});
  }
  persistQueue();
  if (!skipped) toast('Muy bien. Ya tengo con qué empezar.');
  app.lastEventAt = now.toISOString();
  await drain();
  await ensureBoard({ force: true });
}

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
  if (location.hash === '#demo-entrevista') startInterview();
  else checkAlerts();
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
  const sampleReady = claude.use('sample').then((sample) => {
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

  claude.use('dictation').then((d) => {
    app.voice = createVoice(d);
    document.dispatchEvent(new Event('andy:voice'));
  });
  claude.use('assets').then((a) => { app.assets = a; });
  window.addEventListener('online', () => scheduleDrain(1000));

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

  if (app.profileConfirmed && app.profile.interviewDone !== true) {
    await withTimeout(sampleReady, LOAD_TIMEOUT_MS);
    startInterview();
  }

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
      scheduleDrain(3000); // al abrir: ordena lo que haya quedado pendiente
      checkAlerts();
    }
    if (app.fresh) ensureBoard();
    else paint();
  });

  setInterval(() => ensureBoard(), 60000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') ensureBoard();
  });
}

// ---------- avisos y agenda ----------

const alerts = createAlerts({ onDone: (id) => handlers.done(id), onSnooze: (id) => handlers.snooze(id) });

function checkAlerts() {
  const fresh = alerts.check(dueAlerts(app.items, new Date()));
  if (fresh) {
    app.lastEventAt = new Date().toISOString();
    ensureBoard();
  }
}

$('agenda-btn').addEventListener('click', () => {
  openAgenda({
    items: app.items,
    now: new Date(),
    onDone: (id) => handlers.done(id),
    onOpen: (id) => {
      const item = find(id);
      if (item) itemMenu(item, handlers, { pinned: pinnedIds().includes(id) });
    },
  });
});

$('settings-btn').addEventListener('click', () => {
  const close = openSettings({
    profile: app.profile,
    usage: app.usage,
    now: new Date(),
    containers: app.containers,
    board: app.board,
    itemsById: byId(),
    actions: {
      async saveSchedule(next) {
        await saveProfile({ schedule: next });
        toast('Horario guardado.');
        await ensureBoard();
        paint();
      },
      async saveLimit(n) {
        await saveProfile({ usageLimit: n });
        toast(`Tope: ${n} consultas al mes.`);
        paint();
      },
      async archiveContainer(id) {
        const c = app.containers.find((x) => x.id === id);
        if (!c) return;
        const next = { ...c, archivedAt: new Date().toISOString() };
        app.containers = app.containers.map((x) => (x.id === id ? next : x));
        await app.store?.putContainer(next).catch(() => toast('No pude guardar el cambio.'));
        toast(`«${c.name}» quitado. Sus cosas siguen guardadas.`);
      },
      redoInterview() {
        close();
        startInterview();
      },
    },
  });
});

setInterval(checkAlerts, 60000);

readCache();
loadQueue();
paint();
mountCapture($('bar'), {
  onSubmit: (c) => capture(c).catch(() => toast('No pude guardar eso. Inténtelo de nuevo.')),
  voice: voiceDelegate,
});
if (app.demo) startDemo();
else start().catch(() => setStatus('Algo falló al arrancar. Recargue la página.'));
