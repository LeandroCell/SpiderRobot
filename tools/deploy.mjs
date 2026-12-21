// Lädt Editor oder Firmware per WLAN auf den Roboter: npm run deploy -- [--firmware | --format-storage] [--robot http://…]
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { readFirmwareBuildId } from './firmware-image.mjs';

const EDITOR_DIR = new URL('../editor/', import.meta.url);
const FIRMWARE_FILE = new URL('../build/firmware.bin', import.meta.url);
const SECRETS_FILE = new URL('../firmware/spider-robot/secrets.h', import.meta.url);
const RESTART_TIMEOUT_MS = 90_000;

async function request(robotUrl, method, path, { timeoutMs = 10_000, ...options } = {}) {
  let response;
  try {
    response = await fetch(new URL(path, robotUrl), { method, signal: AbortSignal.timeout(timeoutMs), ...options });
  } catch (cause) {
    throw new Error(`Keine Verbindung zu ${robotUrl}`, { cause });
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error?.message ?? `Roboter antwortet mit ${response.status}`);
  return body;
}

export async function login(robotUrl, password) {
  const { token } = await request(robotUrl, 'POST', '/api/session', { body: JSON.stringify({ password }) });
  return { authorization: `Bearer ${token}` };
}

/** Gibt den Platz auf dem Roboter frei. Er merkt sich nur acht Anmeldungen, sonst verdrängten Skripte die im Browser. */
export const logout = (robotUrl, headers) => request(robotUrl, 'DELETE', '/api/session', { headers });

/** Lädt alle Editor-Dateien. Nach einem Abbruch einfach erneut aufrufen. */
export async function deployEditor(robotUrl, headers) {
  const names = (await readdir(EDITOR_DIR)).filter((name) => /\.(html|js|css|svg|json|woff2)$/.test(name));
  // Die Startseite zuletzt: Beim ersten Mal erscheint der Editor erst, wenn er vollständig ist.
  names.sort((a, b) => (a === 'index.html') - (b === 'index.html'));
  for (const name of names) {
    const body = gzipSync(await readFile(new URL(name, EDITOR_DIR)), { level: 9 });
    await request(robotUrl, 'PUT', `/api/editor-files/${name}.gz`, { headers, body, timeoutMs: 60_000 });
  }
  return names;
}

/** Lädt die Firmware und wartet, bis der Roboter sie wirklich ausführt. */
export async function deployFirmware(robotUrl, headers, image, { restartTimeoutMs = RESTART_TIMEOUT_MS } = {}) {
  const buildId = readFirmwareBuildId(image);
  const sha256 = createHash('sha256').update(image).digest('hex');
  await request(robotUrl, 'POST', '/api/firmware', {
    headers: { ...headers, 'x-firmware-sha256': sha256 },
    body: image,
    timeoutMs: 180_000,
  });
  const deadline = Date.now() + restartTimeoutMs;
  let runningBuildId;
  while (Date.now() < deadline) {
    // Dieser Abruf bestätigt dem Roboter zugleich, dass die neue Firmware erreichbar ist.
    runningBuildId = (await request(robotUrl, 'GET', '/api/status', { timeoutMs: 3000 }).catch(() => ({}))).buildId;
    if (runningBuildId === buildId) return buildId;
    await sleep(1000);
  }
  throw new Error(runningBuildId
    ? 'Die neue Firmware startet nicht richtig, der Roboter läuft wieder mit der alten'
    : 'Der Roboter meldet sich nach dem Update nicht. Ohne Antwort kehrt er nach 5 Minuten zur alten Firmware zurück');
}

export async function readRobotPassword() {
  const [, password] = /#define ROBOT_PASSWORD "([^"]+)"/.exec(await readFile(SECRETS_FILE, 'utf8')) ?? [];
  if (!password) throw new Error('ROBOT_PASSWORD fehlt in secrets.h');
  return password;
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { robot: { type: 'string', default: 'http://spider-robot.local' }, firmware: { type: 'boolean' }, 'format-storage': { type: 'boolean' } },
  });
  let headers;
  try {
    headers = await login(values.robot, await readRobotPassword());
    if (values['format-storage']) {
      await request(values.robot, 'POST', '/api/storage/format', { headers, timeoutMs: 60_000 });
      console.log('Dateispeicher neu eingerichtet, er ist jetzt leer');
    }
    if (values.firmware) {
      console.log('Firmware wird geladen, der Roboter startet danach neu …');
      console.log(`Neue Firmware läuft (${await deployFirmware(values.robot, headers, await readFile(FIRMWARE_FILE))})`);
    } else {
      console.log(`Editor geladen: ${(await deployEditor(values.robot, headers)).join(', ')}`);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    if (headers) await logout(values.robot, headers).catch(() => {});
  }
}
