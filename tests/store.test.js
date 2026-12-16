import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDb } from './fakes/db.js';
import { createStore } from '../js/platform/store.js';

const tick = () => new Promise((r) => setTimeout(r, 0));

test('ida y vuelta de un ítem por watchItems', async () => {
  const db = fakeDb();
  const store = createStore(db);
  const seen = [];
  const stop = store.watchItems((items, meta) => seen.push({ items, meta }));
  await store.putItem({ id: 'a1', title: 'Comprar pan' });
  await tick();
  const last = seen.at(-1);
  assert.equal(last.items.length, 1);
  assert.equal(last.items[0].title, 'Comprar pan');
  assert.equal(last.meta.fromCache, false);
  last.items[0].title = 'editable'; // copia, no el snapshot congelado
  stop();
});

test('putItems escribe uno por documento', async () => {
  const db = fakeDb();
  await createStore(db).putItems([{ id: 'a' }, { id: 'b' }]);
  assert.deepEqual(db.writes, [['set', 'items/a'], ['set', 'items/b']]);
});

test('store no escribe perfil por defecto si la lectura vino de caché', async () => {
  const db = fakeDb({ fromCache: true });
  const res = await createStore(db).getProfile();
  assert.deepEqual(res, { profile: null, confirmed: false });
  assert.equal(db.writes.length, 0);
});

test('getProfile confirmado sin perfil y con perfil', async () => {
  const db = fakeDb();
  const store = createStore(db);
  assert.deepEqual(await store.getProfile(), { profile: null, confirmed: true });
  await store.saveProfile({ interviewDone: true });
  const { profile, confirmed } = await store.getProfile();
  assert.equal(confirmed, true);
  assert.equal(profile.interviewDone, true);
});

test('uso, tablero y contenedores', async () => {
  const db = fakeDb();
  const store = createStore(db);
  assert.equal(await store.getUsage(), null);
  await store.saveUsage({ month: '2026-12', calls: 3 });
  assert.deepEqual(await store.getUsage(), { month: '2026-12', calls: 3 });
  await store.saveBoard({ cards: [] });
  assert.deepEqual(await store.getBoard(), { cards: [] });
  let got = null;
  store.watchContainers((cs) => { got = cs; });
  await store.putContainer({ id: 'p1', kind: 'proyecto', name: 'Casa' });
  await tick();
  assert.equal(got[0].name, 'Casa');
});

test('un ítem sin id no se guarda', async () => {
  await assert.rejects(createStore(fakeDb()).putItem({ title: 'x' }));
});

test('chat se guarda y vuelve ordenado', async () => {
  const store = createStore(fakeDb());
  await store.putChat({ id: 'm2', at: '2026-12-16T10:01:00Z', from: 'andy', text: 'b' });
  await store.putChat({ id: 'm1', at: '2026-12-16T10:00:00Z', from: 'me', text: 'a' });
  assert.deepEqual((await store.getChat()).map((m) => m.id), ['m1', 'm2']);
});
