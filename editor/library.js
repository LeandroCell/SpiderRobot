import { MAX_NAME_LENGTH, parseMotion } from './motion.js';

const PREFIX = 'motion:';

/** Kennung wie auf dem Roboter erlaubt: lesbar aus dem Namen, dazu vier zufällige Zeichen. */
function createId(name) {
  const readable = name.toLowerCase()
    .replace(/[äöüß]/g, (letter) => ({ ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' })[letter])
    .replace(/[^a-z0-9]+/g, '-').slice(0, 27).replace(/^-+|-+$/g, '');
  const random = Array.from(crypto.getRandomValues(new Uint8Array(4)), (byte) => (byte % 36).toString(36)).join('');
  return `${readable || 'bewegung'}-${random}`;
}

/** Hängt eine Nummer an, wenn es den Namen schon gibt. */
export function uniqueName(name, takenNames) {
  if (!takenNames.includes(name)) return name;
  const [, base, number] = /^(.*?)(?: (\d{1,3}))?$/s.exec(name);
  const suffix = ` ${Number(number ?? 1) + 1}`;
  return uniqueName([...base].slice(0, MAX_NAME_LENGTH - suffix.length).join('') + suffix, takenNames);
}

/** Eigene Bewegungen in diesem Browser. storage ist localStorage, Schreiben kann also scheitern. */
export function createLibrary(storage) {
  /** field: motion oder robotVersion */
  function read(id, field) {
    try {
      return parseMotion(new TextEncoder().encode(JSON.stringify(JSON.parse(storage.getItem(PREFIX + id))[field])));
    } catch {
      return null;
    }
  }

  function write(id, changes) {
    const entry = { motion: read(id, 'motion'), robotVersion: read(id, 'robotVersion'), ...changes };
    storage.setItem(PREFIX + id, JSON.stringify(entry));
  }

  return {
    /** name ist null, wenn der Eintrag beschädigt ist. */
    list() {
      const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((key) => key.startsWith(PREFIX));
      return keys.map((key) => key.slice(PREFIX.length))
        .map((id) => ({ id, name: read(id, 'motion')?.name ?? null }))
        .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'de') || a.id.localeCompare(b.id));
    },
    get: (id) => read(id, 'motion'),
    add(motion) {
      const id = createId(motion.name);
      write(id, { motion });
      return id;
    },
    save: (id, motion) => write(id, { motion }),
    /** Die Fassung, die dieser Browser zuletzt auf dem Roboter gesehen hat, sonst null. */
    getRobotVersion: (id) => read(id, 'robotVersion'),
    setRobotVersion(id, robotVersion) {
      if (storage.getItem(PREFIX + id) === null) return; // inzwischen gelöscht
      try {
        write(id, { robotVersion });
      } catch { /* Dann fragt der Editor beim nächsten Laden einmal zu viel nach. */ }
    },
    /** Liefert eine Funktion, die das Löschen zurücknimmt. */
    remove(id) {
      const entry = storage.getItem(PREFIX + id);
      storage.removeItem(PREFIX + id);
      return () => storage.setItem(PREFIX + id, entry);
    },
    /** Kennung der Bewegung, die ein storage-Ereignis eines anderen Tabs betrifft, sonst null. */
    changedId: ({ key }) => (key?.startsWith(PREFIX) ? key.slice(PREFIX.length) : null),
  };
}
