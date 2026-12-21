/**
 * localStorage oder, wenn der Browser es verbietet, ein Ersatz im Arbeitsspeicher. isLasting sagt, ob etwas
 * über das Schließen der Seite hinaus bleibt.
 */
export function openBrowserStorage(getStorage) {
  try {
    const storage = getStorage();
    storage.getItem('');
    return { storage, isLasting: true };
  } catch {
    return { storage: createMemoryStorage(), isLasting: false };
  }
}

function createMemoryStorage() {
  const entries = new Map();
  return {
    get length() { return entries.size; },
    key: (index) => [...entries.keys()][index] ?? null,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => { entries.set(key, String(value)); },
    removeItem: (key) => { entries.delete(key); },
  };
}
