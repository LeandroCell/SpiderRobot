export const SERVO_NAMES = ['R1', 'R2', 'L1', 'L2', 'R4', 'R3', 'L3', 'L4'];

const REQUEST_TIMEOUT_MS = 4000;
const TOKEN_KEY = 'robotToken'; // gleicher Name wie auf der alten Seite unter /classic

function isAngle(value) {
  return value === null || (Number.isInteger(value) && value >= 0 && value <= 180);
}

/** Der Roboter antwortet, aber nicht so, wie dieser Editor es erwartet. */
export class InvalidAnswerError extends Error {}

/** Der Roboter hat die Anfrage abgelehnt. message ist für Menschen, code fürs Programm. */
export class RobotError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** Einzige Stelle im Editor, die mit dem Roboter spricht. storage behält die Anmeldung, etwa localStorage. */
export function createRobotClient({ fetch, storage }) {
  let unsavedToken = null; // wenn der Browser die Anmeldung nicht speichern kann
  const getToken = () => unsavedToken ?? storage.getItem(TOKEN_KEY);

  function forgetToken() {
    unsavedToken = null;
    storage.removeItem(TOKEN_KEY);
  }

  async function request(method, path, content) {
    const token = getToken();
    const response = await fetch(path, {
      method,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      body: content && JSON.stringify(content),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const body = await response.json().catch((error) => {
      if (error instanceof SyntaxError) return null;
      throw error; // Verbindung mitten in der Antwort abgebrochen
    });
    if (response.ok && body) return body;
    if (response.ok) throw new RobotError('UNREADABLE', 'Die Antwort des Roboters ist nicht lesbar');
    const { code = 'UNKNOWN', message = `Roboter antwortet mit ${response.status}` } = body?.error ?? {};
    if (code === 'UNAUTHORIZED') forgetToken();
    throw new RobotError(code, message);
  }

  return {
    get isLoggedIn() {
      return getToken() !== null;
    },
    async login(password) {
      const { token } = await request('POST', '/api/session', { password });
      forgetToken();
      try {
        storage.setItem(TOKEN_KEY, token);
      } catch {
        unsavedToken = token;
      }
    },
    async logout() {
      try {
        await request('DELETE', '/api/session');
      } finally {
        forgetToken();
      }
    },
    /** Soll-Winkel stehen in der Reihenfolge von SERVO_NAMES, null heißt: seit dem Start nicht bewegt. */
    async getStatus() {
      const status = await request('GET', '/api/status');
      if (status.angles?.length !== SERVO_NAMES.length || !status.angles.every(isAngle)) {
        throw new InvalidAnswerError('Status des Roboters ist ungültig');
      }
      return status;
    },
    /** Geht immer ohne Anmeldung. */
    stop: () => request('POST', '/api/stop'),
    /** Liefert [{ id, name }], name ist null bei beschädigten Dateien. */
    listMotions: async () => (await request('GET', '/api/motions')).motions,
    getMotion: (id) => request('GET', `/api/motions/${id}`),
    saveMotion: (id, motion) => request('PUT', `/api/motions/${id}`, motion),
    removeMotion: (id) => request('DELETE', `/api/motions/${id}`),
    playMotion: (id) => request('POST', '/api/playback', { motion: id }),
    /** Spielt eine Bewegung, die Sesame mitbringt. */
    playCommand: (command) => request('POST', '/api/playback', { command }),
    getWifi: () => request('GET', '/api/wifi'),
    /** Liefert null, solange die Suche läuft. */
    async scanWifi() {
      const networks = await request('GET', '/api/wifi/scan');
      return Array.isArray(networks) ? networks : null;
    },
    /** Startet nur den Versuch, das Ergebnis steht danach in getWifi(). */
    connectWifi: (ssid, password) => request('PUT', '/api/wifi', { ssid, password }),
    forgetWifi: () => request('DELETE', '/api/wifi'),
  };
}
