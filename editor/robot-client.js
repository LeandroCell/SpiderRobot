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
  async function request(method, path, content) {
    const token = storage.getItem(TOKEN_KEY);
    const response = await fetch(path, {
      method,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      body: content && JSON.stringify(content),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const body = await response.json().catch(() => null);
    if (response.ok && body) return body;
    const { code = 'UNKNOWN', message = `Roboter antwortet mit ${response.status}` } = body?.error ?? {};
    if (code === 'UNAUTHORIZED') storage.removeItem(TOKEN_KEY);
    throw new RobotError(code, message);
  }

  return {
    get isLoggedIn() {
      return storage.getItem(TOKEN_KEY) !== null;
    },
    async login(password) {
      storage.setItem(TOKEN_KEY, (await request('POST', '/api/session', { password })).token);
    },
    async logout() {
      try {
        await request('DELETE', '/api/session');
      } finally {
        storage.removeItem(TOKEN_KEY);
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
