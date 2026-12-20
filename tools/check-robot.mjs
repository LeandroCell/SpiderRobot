// Prüft die Grundlage am echten Roboter: npm run check:robot -- [--robot http://…]
// Vorher: npm run build:fw und node tools/in-linux.mjs tools/build-broken-firmware.sh
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { deployEditor, deployFirmware, login, readRobotPassword } from './deploy.mjs';
import { readFirmwareBuildId } from './firmware-image.mjs';

const { values } = parseArgs({ options: { robot: { type: 'string', default: 'http://spider-robot.local' } } });
let robotUrl = values.robot;
const password = await readRobotPassword();
const firmware = await readFile(new URL('../build/firmware.bin', import.meta.url));
const crashingFirmware = await readFile(new URL('../build/broken-crash.bin', import.meta.url));
const hangingFirmware = await readFile(new URL('../build/broken-hang.bin', import.meta.url));
let headers;

const call = (method, path, body) => fetch(new URL(path, robotUrl), {
  method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(10_000),
});
const getStatus = async () => (await call('GET', '/api/status')).json();

/** Sendet nur den Anfang einer Datei und trennt dann die Verbindung. */
function uploadPartly(method, path, content, extraHeaders = {}) {
  return new Promise((resolve) => {
    const req = httpRequest(new URL(path, robotUrl), {
      method, headers: { ...headers, ...extraHeaders, 'content-length': content.length },
    });
    req.on('error', resolve);
    req.write(content.subarray(0, content.length >> 1), () => req.destroy());
    req.on('close', resolve);
  });
}

async function waitForStatus(isWanted, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const status = await getStatus().catch(() => null);
    if (status && isWanted(status)) return status;
    await sleep(500);
  }
  throw new Error('Zeit abgelaufen');
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function checkRollback(brokenFirmware) {
  const error = await deployFirmware(robotUrl, headers, brokenFirmware, { restartTimeoutMs: 60_000 }).catch((e) => e);
  assert(/wieder mit der alten/.test(error?.message), error?.message ?? 'kaputte Firmware läuft');
  assert((await call('GET', '/api/wifi')).status === 401, 'Roboter hat gar nicht neu gestartet');
  headers = await login(robotUrl, password);
}

const checks = {
  async 'Firmware-Update gelingt'() {
    await deployFirmware(robotUrl, headers, firmware);
    headers = await login(robotUrl, password);
  },
  async 'Abgebrochenes Update lässt die Firmware weiterlaufen'() {
    const sha256 = createHash('sha256').update(firmware).digest('hex');
    await uploadPartly('POST', '/api/firmware', firmware, { 'x-firmware-sha256': sha256 });
    await waitForStatus((status) => status.buildId === readFirmwareBuildId(firmware), 30_000);
    assert((await call('GET', '/api/wifi')).ok, 'Roboter hat neu gestartet');
  },
  async 'Veränderte Firmware wird abgelehnt'() {
    const changedFirmware = Buffer.from(firmware);
    changedFirmware[firmware.length >> 1] ^= 1;
    const sha256 = createHash('sha256').update(firmware).digest('hex');
    const response = await fetch(new URL('/api/firmware', robotUrl), {
      method: 'POST', headers: { ...headers, 'x-firmware-sha256': sha256 }, body: changedFirmware,
      signal: AbortSignal.timeout(180_000),
    });
    assert(response.status === 422, `Antwort ${response.status}`);
    assert((await call('GET', '/api/wifi')).ok, 'Roboter hat neu gestartet');
  },
  'Abstürzende Firmware: Rückkehr zur alten': () => checkRollback(crashingFirmware),
  'Hängende Firmware: Rückkehr zur alten': () => checkRollback(hangingFirmware),
  async 'Langsamer Absender blockiert den Stopp nur kurz'() {
    const slow = httpRequest(new URL('/api/session', robotUrl), { method: 'POST', headers: { 'content-length': 10_000 } });
    slow.on('error', () => {});
    const drip = setInterval(() => slow.write('x'), 500);
    await sleep(700);
    const before = performance.now();
    const response = await call('POST', '/api/stop').finally(() => clearInterval(drip));
    slow.destroy();
    const duration = Math.round(performance.now() - before);
    assert(response.ok && duration < 4000, `Stopp nach ${duration} ms`);
  },
  async 'Abgebrochener Editor-Upload, zweiter Versuch gelingt'() {
    await uploadPartly('PUT', '/api/editor-files/app.js.gz', Buffer.alloc(20_000));
    await deployEditor(robotUrl, headers);
    const page = await fetch(values.robot, { signal: AbortSignal.timeout(10_000) });
    assert((await page.text()).includes('id="stop"'), 'Editor wird nicht ausgeliefert');
    assert(!page.url.includes('.local'), 'Startseite leitet nicht auf die IP-Adresse um');
  },
  async 'Falsches WLAN-Passwort: Der Roboter kehrt ins gespeicherte Heimnetz zurück'() {
    const { savedSsid } = await (await call('GET', '/api/wifi')).json();
    assert(savedSsid, 'Es ist kein Heimnetz gespeichert');
    assert((await call('PUT', '/api/wifi', { ssid: savedSsid, password: 'absichtlich-falsch' })).status === 202, 'abgelehnt');
    await sleep(3000);
    assert(!await getStatus().catch(() => null), 'Roboter hat die Verbindung nicht getrennt');
    await waitForStatus((status) => status.networkConnected, 90_000);
  },
  async 'Stopp hält eine laufende Bewegung an'() {
    await call('POST', '/api/command', { command: 'dance' });
    await waitForStatus((status) => status.angles.some((angle) => angle !== null), 5000);
    await sleep(700);
    const before = performance.now();
    await call('POST', '/api/stop');
    const duration = Math.round(performance.now() - before);
    console.log(`  Antwort auf Stopp nach ${duration} ms`);
    assert(duration < 500, 'Stopp ist zu langsam');
    const { angles, currentCommand } = await getStatus();
    await sleep(1500);
    assert(currentCommand === '', 'Bewegung läuft noch');
    assert(String((await getStatus()).angles) === String(angles), 'Winkel ändern sich nach dem Stopp');
  },
};

// Ab hier die IP-Adresse: Windows sucht .local-Namen immer wieder neu, das verfälscht die Zeiten.
const { networkIP } = await getStatus();
if (networkIP) robotUrl = `http://${networkIP}`;
headers = await login(robotUrl, password);
for (const [name, check] of Object.entries(checks)) {
  try {
    await check();
    console.log(`ok      ${name}`);
  } catch (error) {
    console.log(`FEHLER  ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}
