import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLibrary, uniqueName } from '../library.js';
import { createMotion } from '../motion-edit.js';

function memoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

test('keeps motions across a restart, sorted by name', () => {
  const storage = memoryStorage();
  const library = createLibrary(storage);
  const wave = library.add(createMotion('Winken'));
  library.add(createMotion('äsen'));
  library.add(createMotion('Bücken'));
  library.save(wave, { ...createMotion('Winken'), repeat: 5 });
  storage.setItem('robotToken', 'abc');
  const reopened = createLibrary(storage);
  assert.deepEqual(reopened.list().map(({ name }) => name), ['äsen', 'Bücken', 'Winken']);
  assert.equal(reopened.get(wave).repeat, 5);
});

test('creates ids the robot accepts, different ones for equal names', () => {
  const library = createLibrary(memoryStorage());
  for (const name of ['Grüß Gott, Welt!', '🕷', 'x'.repeat(40), '---']) {
    const ids = [library.add(createMotion(name)), library.add(createMotion(name))];
    assert.notEqual(ids[0], ids[1]);
    for (const id of ids) assert.match(id, /^[a-z0-9][a-z0-9-]{0,31}$/, name);
  }
  assert.match(library.add(createMotion('Grüß Gott')), /^gruess-gott-/);
});

test('brings a removed motion back unchanged', () => {
  const library = createLibrary(memoryStorage());
  const id = library.add(createMotion('Winken'));
  const restore = library.remove(id);
  assert.deepEqual([library.list(), library.get(id)], [[], null]);
  restore();
  assert.deepEqual(library.get(id), createMotion('Winken'));
});

test('lists a damaged entry without a name, so that it can be removed', () => {
  const storage = memoryStorage();
  storage.setItem('motion:kaputt', '{"version":1');
  storage.setItem('motion:falsch', JSON.stringify({ motion: { ...createMotion('x'), repeat: 101 } }));
  const library = createLibrary(storage);
  assert.deepEqual(library.list(), [{ id: 'falsch', name: null }, { id: 'kaputt', name: null }]);
  assert.equal(library.get('kaputt'), null);
  library.remove('kaputt');
  assert.equal(library.list().length, 1);
});

test('passes on that the browser could not save', () => {
  const library = createLibrary({ ...memoryStorage(), length: 0, setItem() { throw new Error('QuotaExceededError'); } });
  assert.throws(() => library.add(createMotion('Winken')), /Quota/);
});

test('numbers a name that is taken and keeps it short enough', () => {
  assert.equal(uniqueName('Winken', []), 'Winken');
  assert.equal(uniqueName('Winken', ['Winken', 'Winken 2']), 'Winken 3');
  assert.equal(uniqueName('Winken 2', ['Winken 2']), 'Winken 3');
  const long = '🕷'.repeat(40);
  assert.equal(uniqueName(long, [long]), `${'🕷'.repeat(38)} 2`);
});
