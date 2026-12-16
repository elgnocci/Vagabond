// Doble en memoria del namespace `db` del artifact (misma forma de snapshots).
export function fakeDb({ fromCache = false } = {}) {
  const docs = new Map();
  const listeners = new Set();
  const writes = [];
  const freeze = (v) => Object.freeze(structuredClone(v));
  const docSnap = (path) => ({
    id: path.split('/').pop(),
    exists: docs.has(path),
    data: () => (docs.has(path) ? freeze(docs.get(path)) : undefined),
    metadata: { fromCache },
  });
  const collSnap = (path) => ({
    docs: [...docs.keys()].filter((k) => k.startsWith(path + '/') && k.split('/').length === path.split('/').length + 1).sort().map(docSnap),
    metadata: { fromCache },
  });
  const notify = () => listeners.forEach((l) => l());
  return {
    writes,
    seed(path, value) { docs.set(path, structuredClone(value)); },
    doc(path) {
      return {
        get: async () => docSnap(path),
        set: async (value) => { writes.push(['set', path]); docs.set(path, structuredClone(value)); notify(); },
        delete: async () => { writes.push(['delete', path]); docs.delete(path); notify(); },
      };
    },
    collection(path) {
      return {
        get: async () => collSnap(path),
        onSnapshot(cb) {
          const l = () => cb(collSnap(path));
          listeners.add(l);
          queueMicrotask(l);
          return () => listeners.delete(l);
        },
      };
    },
  };
}
