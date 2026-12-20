// Búsqueda local por palabras (sin tildes, con raíces cortas). El «significado» lo agrega Claude en el chat.
const STOP = new Set('que qué para por con del las los una uno unos unas sobre algo esta este esto ese esa eso tengo tiene anote anoté dije hay como cómo cuando cuándo donde dónde mis mi sus pero mas más hoy'.split(' ').map((w) => norm(w)));

export function norm(s) {
  return String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function tokens(s) {
  return norm(s).split(/[^a-z0-9ñ]+/).filter((w) => w.length >= 3 && !STOP.has(w));
}

const stem = (w) => w.slice(0, Math.min(5, w.length));

export function searchItems(items, query, { limit = 15, includeArchived = false } = {}) {
  const q = [...new Set(tokens(query).map(stem))];
  if (!q.length) return [];
  const scored = [];
  for (const item of items) {
    if (item.archivedAt && !includeArchived) continue;
    const fields = [
      [3, item.title],
      [2, [item.area, item.project, ...(item.tags ?? [])].join(' ')],
      [1, `${item.summary ?? ''} ${item.original?.text ?? ''}`],
    ].map(([w, text]) => [w, new Set(tokens(text).map(stem))]);
    let score = 0;
    for (const t of q) {
      const best = Math.max(0, ...fields.filter(([, set]) => set.has(t)).map(([w]) => w));
      score += best;
    }
    if (score > 0) scored.push({ item, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || String(b.item.createdAt).localeCompare(String(a.item.createdAt)))
    .slice(0, limit)
    .map((s) => s.item);
}
