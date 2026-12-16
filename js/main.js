// Arranque de Andy: pinta lo último conocido al instante, conecta guardado y Claude sin bloquear, y mantiene el tablero.
import { DEFAULT_SCHEDULE, momentOfDay, todayLocal, addDays } from './core/time.js';
import { complete, archive, snooze, isActive, newCapture, doneToday, effectiveDue } from './core/items.js';
import { overdueItems } from './core/mood.js';
import { searchItems } from './core/search.js';
import { cleanChatAction, needsConfirm, applyChatAction, cleanCites } from './core/chat.js';
import { renderChat, renderSuggestions } from './ui/chat.js';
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
import { renderAgenda } from './ui/agenda.js';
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
const WEEKDAY = new Intl.DateTimeFormat('es-CL', { weekday: 'long' });
const CHAT_SHOWN = 60;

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
  status: null,
  chat: [],
  tab: 'tablero',
};

const schedule = () => ({ ...DEFAULT_SCHEDULE, ...(app.profile.schedule ?? {}) });
const pinnedIds = () => app.profile.pinnedIds ?? [];
const byId = () => new Map(app.items.map((i) => [i.id, i]));

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((r) => setTimeout(() => r(null), ms))]);
}

function setStatus(text) {
  app.status = text;
  paint();
}

// ---------- pintado ----------

function nextUp(now) {
  const today = todayLocal(now);
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const timed = app.items
    .filter((i) => isActive(i) && i.status === 'clasificado' && effectiveDue(i) === today)
    .map((i) => ({ i, t: i.snoozedUntil?.time ?? i.time }))
    .filter(({ t }) => t && t >= hhmm)
    .sort((a, b) => a.t.localeCompare(b.t));
  return timed[0] ? { time: timed[0].t, title: timed[0].i.title } : null;
}

const USAGE_NOTES = {
  aviso: 'Me permito advertirle que vamos en el 80 % de las consultas del mes. Todo sigue igual; al llegar al tope pasaré a modo ahorro.',
  ahorro: 'Modo ahorro: llegamos al tope de consultas del mes. Sigo trabajando, con respuestas más breves, hasta que empiece el mes nuevo.',
};

function paint() {
  const now = new Date();
  const moment = momentOfDay(now, schedule());
  document.documentElement.dataset.moment = moment;
  const mood = andyMood({ now, items: app.items, lastOpenAt: app.prevOpenAt, schedule: schedule() });
  const level = usageLevel(app.usage, app.profile.usageLimit ?? DEFAULT_LIMIT, now);
  const notes = [];
  if (app.status) notes.push({ text: app.status });
  if (USAGE_NOTES[level]) notes.push({ text: USAGE_NOTES[level], cls: level });
  const today = todayLocal(now);
  renderBoard($('board'), app.board, byId(), handlers, {
    now, moment, pinnedIds: pinnedIds(), notes,
    renderAndyInto: (el) => renderAndy(el, mood),
    counts: {
      overdue: overdueItems(app.items.filter((i) => i.status === 'clasificado' && i.type !== 'evento'), now).length,
      revisar: app.items.filter((i) => isActive(i) && i.status === 'revisar').length,
      done: doneToday(app.items, now),
    },
    next: nextUp(now),
    onSettings: openSettingsPanel,
    onNext: () => go('agenda'),
    onCounter: (kind) => {
      if (kind === 'revisar') openRevisar();
      else if (kind === 'vencidos') go('agenda');
    },
  });
  renderAndy($('andy-chat'), mood === 'durmiendo' ? 'durmiendo' : 'contento');
  if (app.tab === 'agenda') paintAgenda();
  if (app.tab === 'andy') paintChat();
  void today;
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

// Guarda una captura al instante y la deja en la cola. quiet: sin avisos (el chat ya responde). soon: ordenar en 2 s.
async function capture({ kind, text, imageBlob, quiet = false, soon = false }) {
  let imageUrl = null;
  if (imageBlob) {
    if (!app.assets) {
      toast('No puedo guardar fotos aquí. Escríbalo, por favor.');
      return null;
    }
    toast('Subiendo la foto…');
    imageUrl = await uploadPhoto(app.assets, imageBlob);
    if (!imageUrl) {
      toast('No pude subir la foto. Inténtelo de nuevo en un momento.');
      return null;
    }
  }
  const item = newCapture({ kind, text, imageUrl }, new Date());
  upsertLocal([item]);
  if ($('andy')) wagAndy($('andy'));
  if (app.demo) {
    if (!quiet) toast('Guardado (ejemplo: no se guarda de verdad).');
    return item;
  }
  app.queue = enqueue(app.queue, item);
  persistQueue();
  try {
    await app.store?.putItem(item);
    if (!quiet) toast('Guardado.');
  } catch {
    toast('Guardado en este equipo. Lo subo cuando vuelva la conexión.');
  }
  scheduleDrain(soon ? 2000 : DRAIN_DELAY_MS);
  return item;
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
      app.store.getChat().then((msgs) => { app.chat = msgs.slice(-CHAT_SHOWN); paint(); }).catch(() => {});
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

function paintAgenda() {
  renderAgenda($('agenda'), {
    items: app.items,
    now: new Date(),
    onDone: (id) => handlers.done(id),
    onOpen: (id) => {
      const item = find(id);
      if (item) itemMenu(item, handlers, { pinned: pinnedIds().includes(id) });
    },
  });
}

function openSettingsPanel() {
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
}

setInterval(checkAlerts, 60000);

// ---------- pestañas ----------

const TABS = ['tablero', 'andy', 'agenda'];

function go(tab) {
  if (location.hash !== `#${tab}`) location.hash = tab;
  else showTab();
}

function showTab() {
  const h = location.hash.replace('#', '');
  app.tab = TABS.includes(h) ? h : 'tablero';
  for (const t of TABS) $(`view-${t}`).hidden = t !== app.tab;
  for (const a of document.querySelectorAll('.tabs a')) {
    if (a.dataset.tab === app.tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  paint();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', showTab);

function openRevisar() {
  const list = app.items.filter((i) => isActive(i) && i.status === 'revisar');
  if (!list.length) return toast('Nada por revisar. Todo en orden.');
  openSheet({
    title: 'Por revisar',
    message: 'Capturas en que tuve dudas. Toque una para decidir qué hacer.',
    options: list.slice(0, 8).map((i) => ({ label: i.title, value: i.id })),
  }).then((id) => {
    const item = id && find(id);
    if (item) itemMenu(item, handlers, {});
  });
}

// ---------- chat ----------

const chatId = () => globalThis.crypto?.randomUUID?.() ?? `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const chatHandlers = {
  cite(id) {
    const item = find(id);
    if (item) itemMenu(item, handlers, { pinned: pinnedIds().includes(id) });
  },
  async undo(msgId) {
    const msg = app.chat.find((m) => m.id === msgId);
    if (!msg?.undo) return;
    const current = find(msg.undo.id);
    if (msg.undo.before) await saveItem({ ...msg.undo.before });
    else if (current) await saveItem(archive(current, new Date())); // era una captura nueva
    await updateMsg(msg, { state: 'undone' });
    paint();
  },
  async confirm(msgId, yes) {
    const msg = app.chat.find((m) => m.id === msgId);
    if (!msg?.confirm) return;
    if (!yes) {
      await updateMsg(msg, { state: 'cancelled' });
      return addMsg({ from: 'andy', text: 'Entendido, lo dejo como estaba.' });
    }
    const item = find(msg.confirm.id);
    if (!item) return;
    await saveItem(applyChatAction(msg.confirm, item, new Date()));
    await updateMsg(msg, { state: 'done', undo: { id: item.id, before: item } });
    paint();
  },
};

function paintChat() {
  renderChat($('chat-log'), app.chat.slice(-CHAT_SHOWN), byId(), chatHandlers);
}

async function persistMsg(msg) {
  if (app.store && !app.demo && !msg.thinking) await app.store.putChat(msg).catch(() => {});
}

async function addMsg(partial) {
  const msg = { id: chatId(), at: new Date().toISOString(), cites: [], state: null, ...partial };
  app.chat.push(msg);
  paintChat();
  await persistMsg(msg);
  return msg;
}

async function updateMsg(msg, patch) {
  Object.assign(msg, patch);
  paintChat();
  await persistMsg(msg);
}

const brief = (i) => ({ id: i.id, title: i.title, type: i.type, status: i.status, due: effectiveDue(i), time: i.snoozedUntil?.time ?? i.time, dueSource: i.dueSource, area: i.area, project: i.project, summary: i.summary, done: Boolean(i.doneAt), createdAt: String(i.createdAt).slice(0, 10) });

function chatCandidates(text, now) {
  const today = todayLocal(now);
  const week = addDays(today, 7);
  const active = app.items.filter((i) => isActive(i) && i.status !== 'pendiente');
  const pool = new Map();
  for (const i of searchItems(app.items, text, { limit: 12 })) pool.set(i.id, i);
  for (const i of active.filter((x) => effectiveDue(x) && effectiveDue(x) <= week)) pool.set(i.id, i);
  for (const i of [...active].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 10)) pool.set(i.id, i);
  return [...pool.values()].slice(0, 25).map(brief);
}

const QUESTION = /\?\s*$|^(qu[eé]|cu[aá]l|cu[aá]ndo|d[oó]nde|c[oó]mo|qui[eé]n|tengo|hay|resumen|ideas)\b/i;

async function sendChat({ kind, text, imageBlob }) {
  const now = new Date();
  if (imageBlob) {
    await addMsg({ from: 'me', text: text || 'Foto' });
    await capture({ kind, text, imageBlob });
    await addMsg({ from: 'andy', text: 'Recibida. Leo la foto y la ordeno en un momento.' });
    return;
  }
  await addMsg({ from: 'me', text });
  const thinking = { id: 'thinking', from: 'andy', text: 'Andy está pensando…', thinking: true };
  app.chat.push(thinking);
  paintChat();
  const history = app.chat.filter((m) => !m.thinking).slice(-9, -1).map((m) => ({ de: m.from === 'me' ? 'usuario' : 'andy', texto: m.text }));
  const res = app.ai && !app.demo
    ? await app.ai.chatTurn({ message: text, history, candidates: chatCandidates(text, now), today: todayLocal(now), weekday: WEEKDAY.format(now) })
    : null;
  app.chat = app.chat.filter((m) => m !== thinking);

  if (!res) return chatFallback({ kind, text });

  const action = cleanChatAction(res.action, app.items, now);
  const cites = cleanCites(res.cites, app.items);
  if (action.kind === 'capturar') {
    const item = await capture({ kind, text: action.text, quiet: true, soon: true });
    return addMsg({ from: 'andy', text: res.reply, cites, undo: item ? { id: item.id, before: null } : null, state: item ? 'done' : null });
  }
  if (action.kind === 'ninguna') return addMsg({ from: 'andy', text: res.reply, cites });
  const item = find(action.id);
  if (needsConfirm(action, item)) {
    return addMsg({ from: 'andy', text: `${res.reply} ¿Confirmo el cambio de fecha?`, cites: [item.id], confirm: action, state: 'pending' });
  }
  await saveItem(applyChatAction(action, item, now));
  await addMsg({ from: 'andy', text: res.reply, cites: [item.id], undo: { id: item.id, before: item }, state: 'done' });
  paint();
}

// Sin Claude: lo que parece pregunta se responde buscando; lo demás se anota.
async function chatFallback({ kind, text }) {
  if (QUESTION.test(text.trim())) {
    const found = searchItems(app.items.filter(isActive), text, { limit: 4 });
    return addMsg({
      from: 'andy',
      text: found.length ? 'No pude consultar a Claude, pero esto es lo que encontré con esas palabras:' : 'No pude consultar a Claude y no encontré nada con esas palabras.',
      cites: found.map((i) => i.id),
    });
  }
  const item = await capture({ kind, text, quiet: true });
  return addMsg({ from: 'andy', text: 'Anotado. Lo ordeno en cuanto pueda hablar con Claude.', undo: item ? { id: item.id, before: null } : null, state: item ? 'done' : null });
}

readCache();
loadQueue();
showTab();
renderSuggestions($('suggestions'), (t) => sendChat({ kind: 'texto', text: t }).catch(() => toast('No pude enviar eso.')));
mountCapture($('bar'), {
  onSubmit: (c) => sendChat(c).catch(() => toast('No pude guardar eso. Inténtelo de nuevo.')),
  voice: voiceDelegate,
  placeholder: 'Anote o pregunte a Andy',
});
if (app.demo) startDemo();
else start().catch(() => setStatus('Algo falló al arrancar. Recargue la página.'));
