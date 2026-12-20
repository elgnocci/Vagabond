// Conexión con Claude a través de `sample`. Nunca lanza: ante cualquier problema devuelve null y la app sigue con reglas.
import { tierFor } from '../core/usage.js';
import { classifyPrompt, boardPrompt, interviewIntro, asData, chatPrompt } from './prompts.js';

export const BATCH_SIZE = 5;
const HHMM = /^\d{2}:\d{2}$/;

export function createAi({ sample, getUsageLevel = () => 'normal', onCall = () => {}, loadImage = null }) {
  async function ask(input, task, extra = {}) {
    if (!sample?.json) return null;
    try {
      const value = await sample.json(input, { modelTier: tierFor(task, getUsageLevel()), ...extra });
      onCall(task);
      return value && typeof value === 'object' ? value : null;
    } catch {
      return null; // rate_limited, not_granted, JSON inválido, red: todo cae al respaldo
    }
  }

  async function classifyChunk(chunk, context) {
    const images = [];
    const captures = [];
    for (const c of chunk) {
      const entry = { id: c.id, kind: c.original?.kind, text: c.original?.text ?? '' };
      const urls = (c.original?.imageUrls?.length ? c.original.imageUrls : [c.original?.imageUrl]).filter(Boolean).slice(0, 3);
      const names = [];
      for (const url of loadImage ? urls : []) {
        try {
          images.push(await loadImage(url));
          names.push(`imagen ${images.length}`);
        } catch { /* sin imagen: se clasifica solo el texto */ }
      }
      if (names.length) entry.image = names.join(', ');
      captures.push(entry);
    }
    const out = await ask(classifyPrompt(captures, context), 'clasificar', images.length ? { images } : {});
    if (!Array.isArray(out?.results)) return null;
    return out.results.filter((r) => r && chunk.some((c) => c.id === r.id) && Array.isArray(r.pieces));
  }

  return {
    async classifyBatch(captures, context) {
      const map = new Map();
      for (let i = 0; i < captures.length; i += BATCH_SIZE) {
        const results = await classifyChunk(captures.slice(i, i + BATCH_SIZE), context);
        if (!results) return map.size ? map : null; // lo que no alcanzó queda pendiente para reintento
        for (const r of results) map.set(r.id, { pieces: r.pieces });
      }
      return map;
    },

    async composeBoard(inputs, { profileNotes = [] } = {}) {
      const brief = (i) => ({ id: i.id, title: i.title, type: i.type, area: i.area, project: i.project, due: i.due, time: i.time, importance: i.importance });
      const data = {
        momento: inputs.moment,
        horario_laboral: inputs.workTime,
        hoy: inputs.day,
        vencidos: inputs.overdue.map(brief),
        para_hoy: inputs.today.map(brief),
        agenda: inputs.events.map(brief),
        candidatos: inputs.candidates.slice(0, 15).map(brief),
        fijados: inputs.pinned.map((i) => i.id),
        por_revisar: inputs.revisar.map(brief),
        proyectos: inputs.projects.map(({ name, nextStep, itemIds }) => ({ name, nextStep, itemIds })),
      };
      if (inputs.dayList) data.lista_del_dia = inputs.dayList;
      const out = await ask(boardPrompt(data, profileNotes), 'tablero');
      if (!Array.isArray(out?.cards)) return null;
      const message = typeof out.message === 'string' ? out.message.trim().slice(0, 300) : '';
      return { greeting: typeof out.greeting === 'string' ? out.greeting : '', cards: out.cards, message };
    },

    // Un turno de chat. candidates: ítems relevantes (búsqueda local + recientes), ya resumidos.
    // images: fotos que el usuario adjuntó (Blob), hasta 3. dayList: cómo va la lista del día.
    async chatTurn({ message, history = [], candidates = [], today, weekday = '', images = [], dayList = null }) {
      const imgs = images.slice(0, 3);
      const prompt = chatPrompt({ message, history: history.slice(-8), candidates: candidates.slice(0, 25), today, weekday, imageCount: imgs.length, dayList });
      const out = await ask(prompt, 'chat', imgs.length ? { cache: false, images: imgs } : { cache: false });
      if (typeof out?.reply !== 'string' || !out.reply.trim()) return null;
      return { reply: out.reply.trim().slice(0, 800), action: out.action ?? { kind: 'ninguna' }, cites: Array.isArray(out.cites) ? out.cites : [] };
    },

    async interviewTurn(history) {
      const messages = [{ role: 'user', content: interviewIntro() }];
      for (const m of history) {
        if (m.role === 'user') messages.push({ role: 'user', content: asData(m.content) });
        else messages.push({ role: 'assistant', content: JSON.stringify({ reply: m.content }) });
      }
      if (messages.at(-1).role !== 'user') return null;
      const out = await ask(messages, 'entrevista', { cache: false });
      if (typeof out?.reply !== 'string' || !out.reply.trim()) return null;
      return { reply: out.reply.trim(), done: out.done === true, extracted: cleanExtracted(out.extracted) };
    },
  };
}

function cleanExtracted(x) {
  const strs = (a, n) => (Array.isArray(a) ? a.filter((s) => typeof s === 'string' && s.trim()).map((s) => s.trim().slice(0, 80)).slice(0, n) : []);
  const schedule = {};
  for (const k of ['wake', 'workStart', 'workEnd', 'sleep']) if (HHMM.test(String(x?.schedule?.[k] ?? ''))) schedule[k] = x.schedule[k];
  const days = x?.schedule?.workDays;
  if (Array.isArray(days) && days.length && days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) schedule.workDays = [...new Set(days)].sort();
  const projects = Array.isArray(x?.projects)
    ? x.projects.filter((p) => typeof p?.name === 'string' && p.name.trim()).slice(0, 15)
      .map((p) => ({ name: p.name.trim().slice(0, 60), nextStep: typeof p.nextStep === 'string' && p.nextStep.trim() ? p.nextStep.trim().slice(0, 140) : null }))
    : [];
  return { areas: strs(x?.areas, 12), projects, schedule, pending: strs(x?.pending, 30) };
}
