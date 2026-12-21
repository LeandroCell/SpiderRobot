import { createHash, randomBytes } from 'node:crypto';
import { parseMotion } from '../editor/motion.js';
import { motionCommands, SERVO_GAP_MS } from '../editor/playback.js';
import { readFirmwareBuildId } from './firmware-image.mjs';

export const FAKE_PASSWORD = 'simulierter-roboter';

const MAX_BODY_BYTES = 16 * 1024;
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MS = 30_000;
const MAX_STORED_MOTIONS = 32;
const SESAME_COMMANDS = [
  'forward', 'backward', 'left', 'right', 'rest', 'stand', 'wave', 'dance', 'swim', 'point', 'pushup', 'bow', 'cute',
  'freaky', 'worm', 'shake', 'shrug', 'dead', 'crab',
];
const WIFI_CONNECT_MS = 1200;
const MOTION_ID = /^[a-z0-9-]{1,32}$/;
const NETWORKS = [
  { ssid: 'Heimnetz', rssi: -48, secure: true },
  { ssid: 'Gastnetz', rssi: -71, secure: false },
];

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    Object.assign(this, { status, code });
  }
}

async function readBody(req, maxBytes) {
  if (Number(req.headers['content-length'] ?? 0) > maxBytes) throw new ApiError(413, 'TOO_LARGE', 'Anfrage ist zu groß');
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function readJson(req) {
  try {
    return JSON.parse(await readBody(req, MAX_BODY_BYTES)) ?? {};
  } catch (error) {
    if (error instanceof ApiError) throw error;
    return {};
  }
}

/**
 * Simulierter Roboter mit derselben Schnittstelle wie firmware/spider-robot/robot-api.h.
 * Beide müssen tools/test/robot-contract.test.js bestehen.
 */
export function createFakeRobot({ password = FAKE_PASSWORD } = {}) {
  const sessions = new Map();
  const files = new Map();
  const motions = new Map();
  const status = {
    firmwareVersion: '0.1.0',
    buildId: '0000000000000000',
    get uptimeSeconds() { return Math.floor(process.uptime()); },
    freeHeapBytes: 150_000,
    angles: Array(8).fill(null),
    currentCommand: '',
    currentMotion: '',
    currentFace: 'rest',
    networkConnected: false,
    storageReady: true,
    apIP: '192.168.4.1',
  };
  const wifi = { connected: false, connecting: false, savedSsid: '' };
  let playback = null; // { startMs, commands, next }
  let failedAttempts = 0;
  let lockedUntil = 0;

  async function login(req) {
    const input = (await readJson(req)).password;
    if (typeof input !== 'string') throw new ApiError(400, 'INVALID_JSON', 'Passwort fehlt');
    if (Date.now() < lockedUntil) throw new ApiError(429, 'LOCKED', 'Zu viele Versuche, bitte 30 Sekunden warten');
    if (input !== password) {
      if (++failedAttempts >= MAX_FAILED_ATTEMPTS) {
        failedAttempts = 0;
        lockedUntil = Date.now() + LOCK_MS;
      }
      throw new ApiError(401, 'WRONG_PASSWORD', 'Passwort ist falsch');
    }
    failedAttempts = 0;
    const token = randomBytes(16).toString('hex');
    sessions.set(`Bearer ${token}`, Date.now() + SESSION_SECONDS * 1000);
    return { token, expiresInSeconds: SESSION_SECONDS };
  }

  /** Holt nach, was seit der letzten Anfrage fällig war. */
  function updatePlayback() {
    while (playback && playback.startMs + playback.next.timeMs <= Date.now()) {
      const { type, servo, angle, face } = playback.next;
      if (type === 'servo') status.angles[servo] = angle;
      if (type === 'face') status.currentFace = face;
      if (type === 'end') stop();
      else playback.next = playback.commands.next().value;
    }
  }

  function stop() {
    playback = null;
    status.currentCommand = '';
    status.currentMotion = '';
    return { ok: true };
  }

  async function play(req) {
    const { motion: id, command: name } = await readJson(req);
    const isValid = typeof id === 'string' ? typeof name !== 'string' && MOTION_ID.test(id) : SESAME_COMMANDS.includes(name);
    if (!isValid) throw new ApiError(422, 'VALIDATION_ERROR', 'Unbekannte Bewegung');
    if (typeof id === 'string' && !motions.has(id)) throw new ApiError(404, 'NOT_FOUND', 'Bewegung nicht gefunden');
    stop();
    if (typeof id !== 'string') {
      status.currentCommand = name;
      return { ok: true };
    }
    const motion = readMotion(id);
    if (!motion) throw new ApiError(500, 'STORAGE_ERROR', 'Bewegung ist beschädigt');
    const commands = motionCommands(motion, SERVO_GAP_MS);
    playback = { startMs: Date.now(), commands, next: commands.next().value };
    status.currentMotion = id;
    return { ok: true };
  }

  async function command(req) {
    const { command: name, face } = await readJson(req);
    if (typeof name !== 'string' && typeof face !== 'string') {
      throw new ApiError(400, 'INVALID_JSON', 'command oder face fehlt');
    }
    if (typeof face === 'string') status.currentFace = face;
    if (typeof name === 'string') {
      stop();
      if (name !== 'stop') status.currentCommand = name;
    }
    return { ok: true };
  }

  /** Liefert null, wenn die Datei beschädigt ist. */
  function readMotion(id) {
    try {
      return parseMotion(motions.get(id));
    } catch {
      return null;
    }
  }

  function listMotions() {
    return { motions: [...motions.keys()].map((id) => ({ id, name: readMotion(id)?.name ?? null })) };
  }

  async function motionFile(req, id) {
    const content = await readBody(req, MAX_BODY_BYTES);
    if (!MOTION_ID.test(id)) throw new ApiError(422, 'VALIDATION_ERROR', 'Kennung der Bewegung ist ungültig');
    if (req.method === 'GET') {
      if (!motions.has(id)) throw new ApiError(404, 'NOT_FOUND', 'Bewegung nicht gefunden');
      return motions.get(id);
    }
    if (req.method === 'DELETE') {
      motions.delete(id);
      return { ok: true };
    }
    try {
      parseMotion(content);
    } catch {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Bewegung ist ungültig');
    }
    if (motions.size >= MAX_STORED_MOTIONS && !motions.has(id)) {
      throw new ApiError(409, 'LIMIT_REACHED', 'Es sind schon 32 Bewegungen gespeichert');
    }
    motions.set(id, content);
    return { ok: true };
  }

  async function connectWifi(req) {
    const { ssid, password: wifiPassword } = await readJson(req);
    const isValid = typeof ssid === 'string' && typeof wifiPassword === 'string' &&
      Buffer.byteLength(ssid) >= 1 && Buffer.byteLength(ssid) <= 32 && /^$|^.{8,63}$/.test(wifiPassword);
    if (!isValid) throw new ApiError(422, 'VALIDATION_ERROR', 'Name oder Passwort des WLANs ist ungültig');
    if (wifi.connecting) throw new ApiError(409, 'BUSY', 'Es läuft schon ein Verbindungsversuch');
    Object.assign(wifi, { connected: false, connecting: true, lastError: undefined });
    setTimeout(() => {
      wifi.connecting = false;
      if (!NETWORKS.some((network) => network.ssid === ssid)) wifi.lastError = 'Network not found';
      else if (wifiPassword.startsWith('falsch')) wifi.lastError = 'Wrong password or connection rejected';
      else Object.assign(wifi, { connected: true, savedSsid: ssid, ssid, ip: '192.168.1.50', host: 'spider-robot.local', mdns: true, rssi: -48 });
      status.networkConnected = wifi.connected;
    }, WIFI_CONNECT_MS).unref();
    return { ok: true };
  }

  async function updateFirmware(req) {
    const image = await readBody(req, 1_310_720);
    if (!/^[0-9a-f]{64}$/.test(req.headers['x-firmware-sha256'] ?? '')) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Größe oder Prüfsumme der Firmware ist ungültig');
    }
    if (createHash('sha256').update(image).digest('hex') !== req.headers['x-firmware-sha256']) {
      throw new ApiError(422, 'INVALID_FIRMWARE', 'Firmware ist beschädigt, die alte läuft weiter');
    }
    status.buildId = readFirmwareBuildId(image);
    return { ok: true };
  }

  async function saveEditorFile(req, name) {
    const content = await readBody(req, 900_000);
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.gz$/.test(name) || name.length > 40) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Dateiname ist ungültig');
    }
    files.set(name, content);
    return { ok: true };
  }

  async function answer(req) {
    const path = req.url.split('?')[0];
    const route = `${req.method} ${path}`;
    updatePlayback();
    if (route === 'GET /api/status') return status;
    if (route === 'POST /api/stop') return stop();
    if (route === 'POST /api/session') return login(req);
    if (route === 'DELETE /api/session') {
      sessions.delete(req.headers.authorization);
      return { ok: true };
    }
    if (!((sessions.get(req.headers.authorization) ?? 0) > Date.now())) throw new ApiError(401, 'UNAUTHORIZED', 'Anmeldung nötig');

    if (route === 'POST /api/command') return command(req);
    if (route === 'POST /api/playback') return play(req);
    if (route === 'POST /api/storage/format') throw new ApiError(409, 'STORAGE_READY', 'Der Dateispeicher ist in Ordnung');
    if (route === 'GET /api/motions') return listMotions();
    const motion = /^(?:GET|PUT|DELETE) \/api\/motions\/([^/]*)$/.exec(route);
    if (motion) return motionFile(req, motion[1]);
    if (route === 'GET /api/wifi') return wifi;
    if (route === 'GET /api/wifi/scan') return NETWORKS;
    if (route === 'PUT /api/wifi') return connectWifi(req);
    if (route === 'DELETE /api/wifi') {
      wifi.savedSsid = '';
      return { ok: true };
    }
    if (route === 'POST /api/firmware') return updateFirmware(req);
    const editorFile = /^PUT \/api\/editor-files\/([^/]*)$/.exec(route);
    if (editorFile) return saveEditorFile(req, editorFile[1]);
    throw new ApiError(404, 'NOT_FOUND', 'Nicht gefunden');
  }

  async function handle(req, res) {
    let code = req.method === 'PUT' && req.url === '/api/wifi' ? 202 : 200;
    let body;
    try {
      body = await answer(req);
    } catch (error) {
      if (!(error instanceof ApiError)) return res.destroy();
      code = error.status;
      body = { error: { code: error.code, message: error.message } };
    }
    req.resume();
    res.writeHead(code, { 'content-type': 'application/json' });
    res.end(Buffer.isBuffer(body) ? body : JSON.stringify(body));
  }
  return Object.assign(handle, { files, motions });
}
