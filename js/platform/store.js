// Adaptador del almacenamiento del artifact (`db`). Devuelve copias editables, nunca snapshots.
// Regla clave: nunca escribir valores por defecto a partir de una lectura que vino de caché.
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;

const plain = (snap) => structuredClone(snap.data());

function checkId(x) {
  if (typeof x?.id !== 'string' || !SAFE_ID.test(x.id)) throw new Error('id inválido');
}

export function createStore(db) {
  const readDoc = async (path) => {
    const snap = await db.doc(path).get();
    return snap.exists ? plain(snap) : null;
  };
  const watch = (path, cb) =>
    db.collection(path).onSnapshot((snap) => cb(snap.docs.map(plain), { fromCache: Boolean(snap.metadata?.fromCache) }));

  return {
    watchItems: (cb) => watch('items', cb),
    async putItem(item) {
      checkId(item);
      await db.doc(`items/${item.id}`).set(item);
    },
    async putItems(items) {
      for (const item of items) await this.putItem(item); // en serie: una escritura a la vez
    },
    async getProfile() {
      const snap = await db.doc('settings/profile').get();
      if (snap.exists) return { profile: plain(snap), confirmed: true };
      return { profile: null, confirmed: !snap.metadata?.fromCache };
    },
    saveProfile: (profile) => db.doc('settings/profile').set(profile),
    getUsage: () => readDoc('settings/usage'),
    saveUsage: (u) => db.doc('settings/usage').set(u),
    getBoard: () => readDoc('settings/board'),
    saveBoard: (b) => db.doc('settings/board').set(b),
    getDay: () => readDoc('settings/daylist'),
    saveDay: (d) => db.doc('settings/daylist').set(d),
    watchContainers: (cb) => watch('containers', cb),
    async getChat() {
      const snap = await db.collection('chat').get();
      return snap.docs.map(plain).sort((a, b) => String(a.at).localeCompare(String(b.at)));
    },
    async putChat(msg) {
      checkId(msg);
      await db.doc(`chat/${msg.id}`).set(msg);
    },
    async putContainer(c) {
      checkId(c);
      await db.doc(`containers/${c.id}`).set(c);
    },
  };
}
