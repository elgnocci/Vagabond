// Cola de capturas por clasificar. Idempotente por id: encolar dos veces la misma captura no la duplica.
import { applyClassification } from './items.js';

export const QUEUE_KEY = 'andy.queue.v1';
export const BATCH = 5;

export function enqueue(queue, item) {
  return [...queue.filter((q) => q.id !== item.id), item];
}

// classifyBatch(items) -> Map<id,{pieces}>|null ; save(items[]) -> Promise. Devuelve la cola que queda.
export async function drainQueue(queue, { classifyBatch, save, onClassified = () => {} }) {
  let rest = [...queue];
  for (let i = 0; i < queue.length; i += BATCH) {
    const chunk = queue.slice(i, i + BATCH);
    const results = await classifyBatch(chunk);
    if (!results) break; // Claude no está: todo lo que queda espera al próximo intento
    for (const item of chunk) {
      const r = results.get(item.id);
      if (!r) continue;
      const pieces = applyClassification(item, r);
      try {
        await save(pieces);
      } catch {
        continue; // no se pudo guardar: sigue en la cola
      }
      rest = rest.filter((q) => q.id !== item.id);
      onClassified(item, pieces);
    }
  }
  return rest;
}
