// Prüft Updates, Speichern und Stopp am echten Roboter: npm run check:robot -- [--robot http://…] [--only Text]
// Vorher: npm run build:fw und node tools/in-linux.mjs tools/build-broken-firmware.sh
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { motionCommands } from '../editor/playback.js';
import { deployEditor, deployFirmware, login, logout, readRobotPassword } from './deploy.mjs';
import { readFirmwareBuildId } from './firmware-image.mjs';

const { values } = parseArgs({ options: {
  robot: { type: 'string', default: 'http://spider-robot.local' },
  only: { type: 'string', default: '' }, // nur Prüfungen, deren Name diesen Text enthält
} });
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

/** Wartet auf einen Neustart: Danach läuft die Uhr des Roboters wieder von vorn. */
async function waitForRestart(uptimeBefore) {
  await waitForStatus((status) => status.uptimeSeconds < uptimeBefore, 90_000);
}

/** Spielt dieselbe Firmware noch einmal auf. Die Anmeldung muss den Neustart überstehen. */
async function reinstallFirmware() {
  const loggedOut = await login(robotUrl, password);
  await logout(robotUrl, loggedOut);
  const { uptimeSeconds } = await getStatus();
  await deployFirmware(robotUrl, headers, firmware);
  await waitForRestart(uptimeSeconds);
  assert((await call('GET', '/api/wifi')).ok, 'Anmeldung ging beim Neustart verloren');
  const response = await fetch(new URL('/api/wifi', robotUrl), { headers: loggedOut, signal: AbortSignal.timeout(10_000) });
  assert(response.status === 401, 'Abgemeldetes Gerät ist nach dem Neustart wieder angemeldet');
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function checkRollback(brokenFirmware) {
  const { uptimeSeconds: uptimeBefore } = await getStatus();
  const error = await deployFirmware(robotUrl, headers, brokenFirmware, { restartTimeoutMs: 60_000 }).catch((e) => e);
  assert(/wieder mit der alten/.test(error?.message), error?.message ?? 'kaputte Firmware läuft');
  const { uptimeSeconds } = await getStatus();
  assert(uptimeSeconds < uptimeBefore, 'Roboter hat gar nicht neu gestartet');
}

const checks = {
  async '32 Bewegungen überstehen einen Neustart'() {
    const { poses, ...wave } = JSON.parse(await readFile(new URL('../fixtures/motions/valid/wave.json', import.meta.url)));
    wave.poses = Array(32).fill(poses).flat();
    const before = (await (await call('GET', '/api/motions')).json()).motions;
    const ids = Array.from({ length: 32 - before.length }, (_, i) => `check-robot-${i}`);
    let slowestSaveMs = 0;
    try {
      for (const [i, id] of ids.entries()) {
        const saveStart = performance.now();
        const response = await call('PUT', `/api/motions/${id}`, { ...wave, name: `Prüfung ${i}`, repeat: i });
        assert(response.ok, `Speichern: Antwort ${response.status}`);
        slowestSaveMs = Math.max(slowestSaveMs, performance.now() - saveStart);
      }
      console.log(`  Speichern dauerte höchstens ${Math.round(slowestSaveMs)} ms`);
      await reinstallFirmware();
      const start = performance.now();
      const { motions } = await (await call('GET', '/api/motions')).json();
      console.log(`  Liste mit ${motions.length} Bewegungen nach ${Math.round(performance.now() - start)} ms`);
      assert(motions.length === 32, 'Bewegungen fehlen');
      for (const [i, id] of ids.entries()) {
        const stored = await (await call('GET', `/api/motions/${id}`)).json();
        assert(JSON.stringify(stored) === JSON.stringify({ ...wave, name: `Prüfung ${i}`, repeat: i }), `${id} hat sich verändert`);
      }
    } finally {
      for (const id of ids) await call('DELETE', `/api/motions/${id}`);
    }
    const after = (await (await call('GET', '/api/motions')).json()).motions;
    assert(JSON.stringify(after) === JSON.stringify(before), 'Vorher gespeicherte Bewegungen haben sich geändert');
  },
  'Firmware-Update gelingt': reinstallFirmware,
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
  async 'Eigene Bewegung: Start, Soll-Winkel wie im Editor, Stopp'() {
    const id = 'check-robot-playback';
    // Jede Pose stellt alle Servos anders, so ist jeder Zwischenstand eindeutig.
    const poses = Array.from({ length: 12 }, (_, i) => ({ angles: Array.from({ length: 8 }, (_, s) => 10 * i + s), durationMs: 250 }));
    const motion = { version: 1, name: 'Prüfung', repeat: 1, poses };
    const states = [];
    for (const { timeMs, type, servo, angle } of motionCommands(motion, 20)) {
      if (type === 'servo') states.push({ timeMs, angles: Object.assign([...(states.at(-1)?.angles ?? [])], { [servo]: angle }) });
    }
    try {
      assert((await call('PUT', `/api/motions/${id}`, motion)).ok, 'Speichern gescheitert');
      const requested = performance.now();
      assert((await call('POST', '/api/playback', { motion: id })).ok, 'Start abgelehnt');
      const answered = performance.now();
      assert((await getStatus()).currentMotion === id, 'Start wird nicht gemeldet');
      console.log(`  Start gemeldet nach ${Math.round(performance.now() - requested)} ms`);
      assert(performance.now() - requested < 1000, 'Start zu spät gemeldet');

      let samples = 0;
      let largestShiftMs = 0;
      for (let status; status?.currentMotion !== '';) {
        const asked = performance.now() - answered;
        status = await getStatus();
        const received = performance.now() - requested;
        // Vor Ende des ersten Durchlaufs aller acht Servos stehen noch alte Winkel dabei.
        const index = states.findIndex(({ angles }) => angles.length === 8 && String(angles) === String(status.angles));
        if (index < 0) {
          assert(asked < 300, `Winkel kommen im Editor nicht vor: ${status.angles}`);
          continue;
        }
        const shownUntil = states[index + 1]?.timeMs ?? Infinity;
        largestShiftMs = Math.max(largestShiftMs, states[index].timeMs - received, asked - shownUntil);
        samples++;
      }
      console.log(`  ${samples} Stichproben, höchstens ${Math.round(largestShiftMs)} ms neben dem Ablauf im Editor`);
      assert(samples > 20 && largestShiftMs < 250, 'Ablauf weicht vom Editor ab');
      assert(String((await getStatus()).angles) === String(poses.at(-1).angles), 'falsche Endstellung');

      await call('PUT', `/api/motions/${id}`, { ...motion, repeat: 0 });
      const durations = [];
      for (let i = 0; i < 10; i++) {
        await call('POST', '/api/playback', { motion: id });
        await sleep(300 + 37 * i);
        const before = performance.now();
        await call('POST', '/api/stop');
        durations.push(performance.now() - before);
        const { angles, currentMotion } = await getStatus();
        await sleep(400);
        assert(currentMotion === '', 'Bewegung läuft noch');
        assert(String((await getStatus()).angles) === String(angles), 'Winkel ändern sich nach dem Stopp');
      }
      durations.sort((a, b) => a - b);
      console.log(`  Antwort auf 10 Stopps: Mitte ${Math.round(durations[5])} ms, höchstens ${Math.round(durations[9])} ms`);
      assert(durations[5] < 100, 'Stopp ist zu langsam');
    } finally {
      await call('POST', '/api/stop');
      await call('DELETE', `/api/motions/${id}`);
    }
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
for (const [name, check] of Object.entries(checks).filter(([title]) => title.includes(values.only))) {
  try {
    await check();
    console.log(`ok      ${name}`);
  } catch (error) {
    console.log(`FEHLER  ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}
await logout(robotUrl, headers).catch(() => {});
