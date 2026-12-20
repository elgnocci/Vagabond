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
import { uploadPhoto, loadImage, shrinkImage } from './platform/photos.js';
import { renderBoard, dueLabel } from './ui/board.js';
import { openDetail } from './ui/detail.js';
import { renderDayTile, openDayPicker } from './ui/daylist.js';
import { renderLibrary } from './ui/library.js';
import { emptyDay, rollDay, syncDone, addToDay, removeFromDay, moveInDay, markDayDone, inDay, streak, needsReminder, needsNightReminder, addToNext, removeFromNext, moveInNext, nextEntries, inNext, pendingToday, canPlanTomorrow, DEFAULT_REMINDERS, DAY_MAX } from './core/daylist.js';
import { correctionOf, addExample, libraryGroups, pickResurface, markSeen, nextSuggestion, mergeInto, shouldCloseWeek, weekSummary, weekText } from './core/extras.js';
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
  dayList: null, // lista del día tal como está guardada
  daySaveTimer: null,
  libQuery: '',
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
  const items = byId();
  const day = currentDay();
  const dayHasItems = day.entries.some((e) => items.has(e.id));
  const dayTile = renderDayTile(day, items, {
    now,
    streak: streak(day, today, schedule()),
    dueLabel: (i) => dueLabel(i, now),
    handlers: dayHandlers,
    tomorrow: canPlanTomorrow(now) ? { count: nextEntries(day).filter((e) => items.has(e.id)).length } : null,
  });
  renderBoard($('board'), app.board, items, handlers, {
    now, moment, pinnedIds: pinnedIds(), notes, dayTile, dayHasItems,
    resurge: resurfaceToday(today),
    hidden: app.profile.hiddenTiles ?? [],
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
  if (app.tab === 'biblioteca') paintLibrary();
}

// ---------- lista del día ----------

// La lista de hoy: si cambió el día, arrastra lo pendiente; marca lo que se hizo por otro camino.
function currentDay() {
  const today = todayLocal(new Date());
  const base = app.dayList ?? emptyDay(today);
  const next = syncDone(rollDay(base, app.items, today), app.items);
  if (next !== app.dayList && app.fresh) {
    app.dayList = next;
    persistDay();
  }
  return next;
}

function persistDay() {
  if (!app.store || !app.fresh || app.demo) return;
  clearTimeout(app.daySaveTimer);
  app.daySaveTimer = setTimeout(() => app.store.saveDay(app.dayList).catch(() => toast('No pude guardar su lista. Revise la conexión.')), 400);
}

function setDay(next) {
  app.dayList = next;
  persistDay();
  paint();
}

function addItemToDay(id) {
  const r = addToDay(currentDay(), id);
  if (!r.ok) {
    toast(`Su lista ya tiene ${DAY_MAX}. Quite una primero.`);
    return false;
  }
  setDay(r.list);
  return true;
}

const reminders = () => ({ ...DEFAULT_REMINDERS, ...(app.profile.reminders ?? {}) });

function addItemToNext(id) {
  const r = addToNext(currentDay(), id);
  if (!r.ok) {
    toast(`La lista de mañana ya tiene ${DAY_MAX}. Quite una primero.`);
    return false;
  }
  setDay(r.list);
  return true;
}

function dayCandidates({ tomorrow = false } = {}) {
  const now = new Date();
  const day = currentDay();
  const inputs = collectBoardInputs({ items: app.items, containers: app.containers, now, schedule: schedule(), pinnedIds: pinnedIds() });
  const pool = new Map(inputs.candidates.map((i) => [i.id, i]));
  for (const i of app.items) {
    if (isActive(i) && i.status === 'clasificado' && (i.type === 'tarea' || i.type === 'recordatorio')) pool.set(i.id, i);
  }
  // Para mañana no se ofrece lo pendiente de hoy: eso pasa solo.
  const skip = (id) => (tomorrow ? inNext(day, id) || pendingToday(day).some((e) => e.id === id) : inDay(day, id));
  return [...pool.values()].filter((i) => !skip(i.id)).slice(0, 30);
}

// start: 'hoy' | 'manana'. Desde las 18:00 el panel trae las dos listas y abre en la de mañana.
function openDayPanel(start = null) {
  const now = new Date();
  const newItem = async (text) => (await capture({ kind: 'texto', text, quiet: true, soon: true })) ?? null;
  const tabs = [{
    key: 'hoy', label: 'Hoy', newHint: 'Algo nuevo para hoy', empty: 'No hay pendientes esperando. Escriba lo que hará hoy.',
    count: () => currentDay().entries.length,
    candidates: () => dayCandidates(),
    onAdd: async (id) => addItemToDay(id),
    onAddText: async (text) => { const item = await newItem(text); return item ? addItemToDay(item.id) : false; },
  }];
  if (canPlanTomorrow(now)) {
    tabs.push({
      key: 'manana', label: 'Mañana', newHint: 'Algo para mañana', empty: 'No hay más pendientes. Escriba lo que hará mañana.',
      count: () => nextEntries(currentDay()).length,
      pendingCount: pendingToday(currentDay()).length,
      planned: () => nextEntries(currentDay()).map((e) => find(e.id)).filter(Boolean).map((i) => ({ id: i.id, title: i.title || i.original?.text || 'Sin título' })),
      candidates: () => dayCandidates({ tomorrow: true }),
      onAdd: async (id) => addItemToNext(id),
      onAddText: async (text) => { const item = await newItem(text); return item ? addItemToNext(item.id) : false; },
      onMove: (id, dir) => setDay(moveInNext(currentDay(), id, dir)),
      onRemove: (id) => setDay(removeFromNext(currentDay(), id)),
    });
  }
  openDayPicker({ tabs, start: start ?? (tabs.length > 1 ? 'manana' : 'hoy') });
}

const dayHandlers = {
  add: () => openDayPanel('hoy'),
  plan: () => openDayPanel('manana'),
  open: (id) => openItem(id),
  done: (id) => handlers.done(id),
  move: (id, dir) => setDay(moveInDay(currentDay(), id, dir)),
  remove: (id) => setDay(removeFromDay(currentDay(), id)),
};

// ---------- Resurge ----------

function resurfaceToday(today) {
  const seen = app.profile.resurfaced ?? {};
  const pick = pickResurface(app.items, today, seen);
  if (pick && seen[pick.id] !== today && app.fresh && !app.demo) {
    saveProfile({ resurfaced: markSeen(seen, pick.id, today) });
  }
  return pick;
}

// ---------- ficha ----------

const areaNames = () => [...new Set([
  ...app.containers.filter((c) => c.kind === 'area' && !c.archivedAt).map((c) => c.name),
  ...app.items.map((i) => i.area).filter(Boolean),
])].sort();

function openItem(id, { swap = false } = {}) {
  const item = find(id);
  if (!item) return;
  openDetail(item, { handlers, swap, pinned: pinnedIds().includes(id) || item.pinned, inDay: inDay(currentDay(), id), areas: areaNames() });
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
    const day = currentDay();
    const map = byId();
    if (day.entries.length) {
      inputs.dayList = day.entries.map((e) => map.get(e.id)).filter(Boolean).map((i) => ({ id: i.id, title: i.title, hecho: day.doneIds.includes(i.id) }));
    }
    let board = null;
    if (app.ai && app.fresh) {
      const raw = await app.ai.composeBoard(inputs, { profileNotes: app.profile.notes ?? [] });
      board = validateAiBoard(raw, inputs);
    }
    app.board = board ?? fallbackBoard(inputs);
    paint();
    // Mensaje del momento: viene en la misma consulta del tablero, sin costo extra. Uno por momento del día.
    const key = `${inputs.day}:${inputs.moment}`;
    if (board?.message && app.fresh && !app.demo && app.profile.lastMomentKey !== key) {
      await saveProfile({ lastMomentKey: key });
      await addMsg({ from: 'andy', text: board.message, kind: 'momento' });
    }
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
  next = { ...next, touchedAt: new Date().toISOString() };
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
    const day = currentDay();
    if (inDay(day, id)) {
      const before = day.doneIds.length;
      setDay(markDayDone(day, id));
      if (before === 2 && app.dayList.doneIds.length === 3) {
        toast('¡Mínimo del día cumplido! Tres de tres. Muevo la cola.');
        if ($('andy')) wagAndy($('andy'));
        return;
      }
    }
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

  open: (id, opts) => openItem(id, opts),

  // Cambios desde la ficha. Si corrigió tipo, área o fecha, Andy lo guarda como ejemplo para la próxima.
  async edit(id, patch) {
    const before = find(id);
    if (!before) return;
    const next = { ...before, ...patch };
    await saveItem(next);
    const ex = before.status !== 'pendiente' ? correctionOf(before, next) : null;
    if (ex) await saveProfile({ examples: addExample(app.profile.examples ?? [], ex) });
    toast(ex ? 'Guardado. Tomo nota para la próxima.' : 'Guardado.');
    app.lastEventAt = new Date().toISOString();
    await ensureBoard();
  },

  async star(id) {
    const item = find(id);
    if (!item) return;
    await saveItem({ ...item, starred: !item.starred });
    toast(item.starred ? 'Quité la estrella.' : 'Destacada. Volverá a aparecer en «Resurge».');
    paint();
  },

  toggleDay(id) {
    const day = currentDay();
    if (inDay(day, id)) {
      setDay(removeFromDay(day, id));
      toast('La saqué de su lista de hoy.');
    } else if (addItemToDay(id)) toast('Agregada a su lista de hoy.');
  },

  async reactivate(id) {
    const item = find(id);
    if (!item) return;
    await saveItem({ ...item, archivedAt: null, doneAt: null });
    toast('De vuelta entre sus cosas.');
    app.lastEventAt = new Date().toISOString();
    await ensureBoard();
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
async function capture({ kind, text, imageUrls = null, quiet = false, soon = false }) {
  const item = newCapture({ kind, text, imageUrls }, new Date());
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
  return { areas: [...areas].slice(0, 20), projects, today: todayLocal(new Date()), examples: app.profile.examples ?? [] };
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
  const { items, containers, dayList } = demoData(new Date());
  app.items = items;
  app.containers = containers;
  app.dayList = dayList;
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
      loadImage,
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
  const savedDay = await withTimeout(app.store.getDay().catch(() => null), LOAD_TIMEOUT_MS);
  if (savedDay?.day) app.dayList = savedDay;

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
      app.store.getChat().then((msgs) => { app.chat = msgs.slice(-CHAT_SHOWN); paint(); checkAlerts(); }).catch(() => checkAlerts());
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
  andyChecks().catch(() => {});
}

// Lo que Andy dice por su cuenta en el chat: aviso de las 08:00, cierre del domingo y una sugerencia de orden al día.
async function andyChecks() {
  if (!app.fresh || app.demo) return;
  const now = new Date();
  const today = todayLocal(now);
  const day = currentDay();
  if (needsReminder(day, now, schedule(), reminders())) {
    setDay({ ...day, remindedDay: today });
    await addMsg({ from: 'andy', text: 'Son más de las 8. ¿Armamos su lista de hoy? Hasta 5 cosas, en orden; con 3 el día está cumplido.', openDay: 'hoy' });
    if (app.tab !== 'andy') toast('¿Armamos su lista de hoy?', { action: { label: 'Armar', onClick: () => openDayPanel('hoy') } });
  }
  if (needsNightReminder(currentDay(), now, schedule(), reminders())) {
    setDay({ ...currentDay(), nightRemindedDay: today });
    await addMsg({ from: 'andy', text: '¿Dejamos lista la de mañana? Hasta 5 cosas, en orden. Lo que quede pendiente de hoy se suma solo.', openDay: 'manana' });
    if (app.tab !== 'andy') toast('¿Dejamos lista la de mañana?', { action: { label: 'Armar', onClick: () => openDayPanel('manana') } });
  }
  if (shouldCloseWeek(now, momentOfDay(now, schedule()), app.profile.lastWeekClose)) {
    await saveProfile({ lastWeekClose: today });
    await addMsg({ from: 'andy', text: weekText(weekSummary(app.items, day, now), streak(day, today, schedule())), kind: 'cierre' });
  }
  if (app.profile.lastSuggestDay !== today) {
    const s = nextSuggestion(app.items, now, { dismissed: app.profile.suggestDismissed ?? [], keepIds: [...day.entries.map((e) => e.id), ...pinnedIds()] });
    if (s) {
      await saveProfile({ lastSuggestDay: today });
      const titles = s.ids.map((id) => `«${find(id)?.title}»`);
      const text = s.kind === 'unir'
        ? `Veo dos que parecen la misma: ${titles.join(' y ')}. ¿Las uno en una sola?`
        : `${s.ids.length === 1 ? 'Hay una tarea sin fecha que nadie toca' : `Hay ${s.ids.length} tareas sin fecha que nadie toca`} hace 3 semanas: ${titles.join(', ')}. ¿${s.ids.length === 1 ? 'La archivo' : 'Las archivo'}? No se borra nada.`;
      await addMsg({ from: 'andy', text, cites: s.ids.slice(0, 4), suggest: s, state: 'pending' });
    }
  }
}

function paintAgenda() {
  renderAgenda($('agenda'), {
    items: app.items,
    now: new Date(),
    onDone: (id) => handlers.done(id),
    onOpen: (id) => openItem(id),
  });
}

function paintLibrary() {
  const q = app.libQuery;
  renderLibrary($('biblioteca'), {
    query: q,
    groups: libraryGroups(app.items, app.containers),
    results: q.trim() ? searchItems(app.items, q, { limit: 40, includeArchived: true }).filter((i) => i.status !== 'pendiente') : [],
  }, {
    onSearch: (text) => { app.libQuery = text; paintLibrary(); },
    onOpen: (id) => openItem(id),
    onReactivate: (id) => handlers.reactivate(id),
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
      async saveTiles(hidden) {
        await saveProfile({ hiddenTiles: hidden });
        paint();
      },
      async saveReminders(next) {
        await saveProfile({ reminders: next });
        toast(next.morning || next.night ? 'Recordatorios guardados.' : 'Listo: Andy no le recordará la lista.');
      },
      backupText: () => JSON.stringify({
        app: 'Andy', exportedAt: new Date().toISOString(),
        items: app.items, containers: app.containers, dayList: app.dayList, profile: app.profile, chat: app.chat,
      }, null, 1),
    },
  });
}

setInterval(checkAlerts, 60000);

// ---------- pestañas ----------

const TABS = ['tablero', 'andy', 'agenda', 'biblioteca'];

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
  }).then((id) => { if (id) openItem(id); });
}

// ---------- chat ----------

const chatId = () => globalThis.crypto?.randomUUID?.() ?? `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const chatHandlers = {
  cite: (id) => openItem(id),
  openDay: (which) => openDayPanel(which === 'manana' && canPlanTomorrow(new Date()) ? 'manana' : 'hoy'),
  async suggest(msgId, yes) {
    const msg = app.chat.find((m) => m.id === msgId);
    const s = msg?.suggest;
    if (!s || msg.state !== 'pending') return;
    if (!yes) {
      await saveProfile({ suggestDismissed: [...(app.profile.suggestDismissed ?? []), ...s.key.split(',')].slice(-200) });
      return updateMsg(msg, { state: 'declined' });
    }
    const now = new Date();
    const before = s.ids.map(find).filter(Boolean);
    if (s.kind === 'unir' && before.length === 2) {
      for (const next of mergeInto(before[0], before[1], now)) await saveItem(next);
    } else {
      for (const item of before) await saveItem(archive(item, now));
    }
    await updateMsg(msg, { state: 'done', undo: { items: before } });
    app.lastEventAt = now.toISOString();
    await addMsg({ from: 'andy', text: s.kind === 'unir' ? 'Listo, quedaron en una sola.' : 'Archivado. Si lo extraña, está en la Biblioteca.' });
    ensureBoard();
  },
  async undo(msgId) {
    const msg = app.chat.find((m) => m.id === msgId);
    if (!msg?.undo) return;
    if (msg.undo.items) {
      for (const it of msg.undo.items) await saveItem({ ...it });
      await updateMsg(msg, { state: 'undone' });
      return paint();
    }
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

async function uploadAll(images) {
  if (app.demo) return images.map((b) => URL.createObjectURL(b)); // ejemplo: solo en este equipo
  if (!app.assets) {
    toast('No puedo guardar fotos aquí. Escríbalo, por favor.');
    return [];
  }
  toast(images.length === 1 ? 'Subiendo la foto…' : `Subiendo ${images.length} fotos…`);
  const urls = [];
  for (const blob of images) {
    const url = await uploadPhoto(app.assets, blob);
    if (url) urls.push(url);
  }
  if (!urls.length) toast('No pude subir las fotos. Inténtelo de nuevo en un momento.');
  else if (urls.length < images.length) toast('Una foto no se pudo subir; sigo con las demás.');
  return urls;
}

const dayBrief = () => {
  const day = currentDay();
  return day.entries.map((e) => find(e.id)).filter(Boolean).map((i) => ({ id: i.id, title: i.title, hecho: day.doneIds.includes(i.id) }));
};

async function sendChat({ kind, text, images = [] }) {
  const now = new Date();
  let imageUrls = [];
  if (images.length) {
    imageUrls = await uploadAll(images);
    if (!imageUrls.length) return;
  }
  await addMsg({ from: 'me', text, ...(imageUrls.length ? { imageUrls } : {}) });
  const thinking = { id: 'thinking', from: 'andy', text: images.length ? 'Andy está mirando la foto…' : 'Andy está pensando…', thinking: true };
  app.chat.push(thinking);
  paintChat();
  const history = app.chat.filter((m) => !m.thinking).slice(-9, -1).map((m) => ({ de: m.from === 'me' ? 'usuario' : 'andy', texto: m.text }));
  let res = null;
  if (app.ai && !app.demo) {
    const blobs = images.length ? await Promise.all(images.map(shrinkImage)) : [];
    res = await app.ai.chatTurn({
      message: text || (blobs.length ? '(solo fotos, sin texto)' : ''), history, candidates: chatCandidates(text, now),
      today: todayLocal(now), weekday: WEEKDAY.format(now), images: blobs, dayList: dayBrief(),
    });
  }
  app.chat = app.chat.filter((m) => m !== thinking);

  if (!res) return chatFallback({ kind, text, imageUrls });

  const action = cleanChatAction(res.action, app.items, now);
  const cites = cleanCites(res.cites, app.items);
  if (action.kind === 'capturar') {
    const item = await capture({ kind, text: text || action.text, imageUrls, quiet: true, soon: true });
    return addMsg({ from: 'andy', text: res.reply, cites, undo: item ? { id: item.id, before: null } : null, state: item ? 'done' : null });
  }
  if (imageUrls.length && action.kind === 'ninguna' && !text) {
    // Solo fotos y Andy no anotó nada: igual se guardan, para no perderlas.
    await capture({ kind, text: '', imageUrls, quiet: true });
  }
  if (action.kind === 'hoy' || action.kind === 'manana') return chatToDay(action, res.reply, kind);
  if (action.kind === 'ninguna') return addMsg({ from: 'andy', text: res.reply, cites });
  const item = find(action.id);
  if (needsConfirm(action, item)) {
    return addMsg({ from: 'andy', text: `${res.reply} ¿Confirmo el cambio de fecha?`, cites: [item.id], confirm: action, state: 'pending' });
  }
  await saveItem(applyChatAction(action, item, now));
  await addMsg({ from: 'andy', text: res.reply, cites: [item.id], undo: { id: item.id, before: item }, state: 'done' });
  paint();
}

// «Hoy tengo que…» / «Mañana tengo que…»: lo existente entra a la lista; lo nuevo se anota y entra. Máximo 5.
async function chatToDay(action, reply, kind) {
  const tomorrow = action.kind === 'manana';
  const put = tomorrow ? addToNext : addToDay;
  const size = (d) => (tomorrow ? nextEntries(d) : d.entries).length;
  let day = currentDay();
  const added = [];
  let left = 0;
  for (const id of action.ids) {
    const r = put(day, id);
    if (r.ok) { day = r.list; added.push(id); } else left++;
  }
  for (const text of action.texts) {
    if (size(day) >= DAY_MAX) { left++; continue; }
    const item = await capture({ kind, text, quiet: true, soon: true });
    if (!item) continue;
    day = put(day, item.id).list;
    added.push(item.id);
  }
  setDay(day);
  const extra = left ? ` Su lista de ${tomorrow ? 'mañana' : 'hoy'} ya tenía ${DAY_MAX}: ${left === 1 ? 'una quedó' : `${left} quedaron`} fuera.` : '';
  return addMsg({ from: 'andy', text: `${reply}${extra}`, cites: added.slice(0, 4) });
}

// Sin Claude: lo que parece pregunta se responde buscando; lo demás se anota.
async function chatFallback({ kind, text, imageUrls = [] }) {
  if (imageUrls.length) {
    const item = await capture({ kind, text, imageUrls, quiet: true });
    return addMsg({ from: 'andy', text: 'Recibida. Leo la foto y la ordeno en cuanto pueda hablar con Claude.', undo: item ? { id: item.id, before: null } : null, state: item ? 'done' : null });
  }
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
renderSuggestions($('suggestions'), (t) => {
  if (t === 'Armar mi lista de hoy') return openDayPanel('hoy');
  sendChat({ kind: 'texto', text: t }).catch(() => toast('No pude enviar eso.'));
});
mountCapture($('bar'), {
  onSubmit: (c) => sendChat(c).catch(() => toast('No pude guardar eso. Inténtelo de nuevo.')),
  voice: voiceDelegate,
  placeholder: 'Anote o pregunte a Andy',
});
if (app.demo) startDemo();
else start().catch(() => setStatus('Algo falló al arrancar. Recargue la página.'));
