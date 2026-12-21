// Diese Regeln gelten für den simulierten und den echten Roboter:
// ROBOT_URL=http://spider-robot.local npm run test:robot
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { readRobotPassword } from '../deploy.mjs';
import { createFakeRobot, FAKE_PASSWORD } from '../fake-robot.mjs';

let robotUrl = process.env.ROBOT_URL;
let password;
let authorization;
let server;

before(async () => {
  if (robotUrl) {
    password = await readRobotPassword();
  } else {
    password = FAKE_PASSWORD;
    server = createServer(createFakeRobot());
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    robotUrl = `http://127.0.0.1:${server.address().port}`;
  }
  authorization = `Bearer ${(await (await post('/api/session', { password })).json()).token}`;
});
after(async () => {
  await call('DELETE', '/api/session', { headers: { authorization } }); // sonst verdrängt jeder Testlauf eine echte Anmeldung
  server?.close();
});

function call(method, path, { body, headers } = {}) {
  return fetch(new URL(path, robotUrl), {
    method, headers, redirect: 'manual', body: body?.constructor === Object ? JSON.stringify(body) : body,
    signal: AbortSignal.timeout(10_000),
  });
}
const post = (path, body, headers) => call('POST', path, { body, headers });

async function assertError(response, status, code) {
  assert.equal(response.status, status);
  assert.equal((await response.json()).error.code, code);
}

const PROTECTED = [
  ['POST', '/api/command'], ['GET', '/api/motions'], ['GET', '/api/motions/a'], ['PUT', '/api/motions/a'], ['DELETE', '/api/motions/a'], ['POST', '/api/playback'], ['POST', '/api/storage/format'], ['GET', '/api/wifi'], ['GET', '/api/wifi/scan'], ['PUT', '/api/wifi'],
  ['DELETE', '/api/wifi'], ['POST', '/api/firmware'], ['PUT', '/api/editor-files/app.js.gz'], ['GET', '/api/missing'],
];

test('answers status and stop without a login', async () => {
  const status = await (await call('GET', '/api/status')).json();
  assert.equal(status.angles.length, 8);
  assert.match(status.buildId, /^[0-9a-f]{16}$/);
  assert.equal((await post('/api/stop')).status, 200);
});

test('refuses everything else without a token or with a wrong one', async () => {
  const wrong = [undefined, 'Bearer ', `Bearer ${'0'.repeat(32)}`, authorization.slice(0, -1), authorization.slice(7)];
  for (const [method, path] of PROTECTED) {
    for (const value of wrong) {
      const headers = value === undefined ? {} : { authorization: value };
      const body = method === 'GET' ? undefined : '{}';
      await assertError(await call(method, path, { headers, body }), 401, 'UNAUTHORIZED');
    }
  }
});

test('refuses a large body without a login before reading it', async () => {
  const status = await new Promise((resolve, reject) => {
    const req = request(new URL('/api/firmware', robotUrl), {
      method: 'POST', headers: { 'content-length': 1_000_000 },
    }, (res) => resolve(res.resume().statusCode));
    req.on('error', reject);
    req.write('x');
    setTimeout(() => req.destroy(new Error('keine Antwort')), 5000).unref();
  });
  assert.equal(status, 401);
});

test('ends a login on request', async () => {
  const { token } = await (await post('/api/session', { password })).json();
  const headers = { authorization: `Bearer ${token}` };
  assert.equal((await call('GET', '/api/wifi', { headers })).status, 200);
  assert.equal((await call('DELETE', '/api/session', { headers })).status, 200);
  await assertError(await call('GET', '/api/wifi', { headers }), 401, 'UNAUTHORIZED');
  assert.equal((await call('GET', '/api/wifi', { headers: { authorization } })).status, 200);
});

test('refuses a login without a password', async () => {
  for (const body of ['', '{', '{}', '[]', '{"password":1}']) {
    await assertError(await post('/api/session', body), 400, 'INVALID_JSON');
  }
});

test('starts a motion after login and stops it without one', async () => {
  assert.equal((await post('/api/command', { command: 'wave' }, { authorization })).status, 200);
  assert.equal((await (await call('GET', '/api/status')).json()).currentCommand, 'wave');
  await post('/api/stop');
  assert.equal((await (await call('GET', '/api/status')).json()).currentCommand, '');
});

test('refuses invalid commands', async () => {
  for (const body of ['', '{}', '{"command":1}']) {
    await assertError(await post('/api/command', body, { authorization }), 400, 'INVALID_JSON');
  }
  await assertError(await post('/api/command', 'x'.repeat(17_000), { authorization }), 413, 'TOO_LARGE');
});

test('refuses invalid WiFi data and never returns a password', async () => {
  const headers = { authorization };
  for (const body of [{}, { ssid: '', password: '' }, { ssid: 'a', password: 'short' }, { ssid: 'x'.repeat(33), password: '' }]) {
    await assertError(await call('PUT', '/api/wifi', { body, headers }), 422, 'VALIDATION_ERROR');
  }
  const wifi = await (await call('GET', '/api/wifi', { headers })).json();
  assert.equal(typeof wifi.savedSsid, 'string');
  assert.ok(!Object.keys(wifi).some((key) => /pass/i.test(key)));
});

test('refuses editor files with unexpected names', async () => {
  for (const name of ['app.js', '.gz', 'a..js.gz', 'A.js.gz', '%2e%2e.gz', `${'x'.repeat(40)}.js.gz`]) {
    const response = await call('PUT', `/api/editor-files/${name}`, { body: 'x', headers: { authorization } });
    await assertError(response, 422, 'VALIDATION_ERROR');
  }
});

test('refuses firmware with a missing or wrong checksum and keeps running', async () => {
  const before = (await (await call('GET', '/api/status')).json()).buildId;
  const body = Buffer.alloc(4096, 0xe9);
  await assertError(await post('/api/firmware', body, { authorization }), 422, 'VALIDATION_ERROR');
  const wrong = { authorization, 'x-firmware-sha256': '0'.repeat(64) };
  await assertError(await post('/api/firmware', body, wrong), 422, 'INVALID_FIRMWARE');
  assert.equal((await (await call('GET', '/api/status')).json()).buildId, before);
});

const motionFixture = (path) => readFileSync(new URL(`../../fixtures/motions/${path}.json`, import.meta.url));
const motionPath = (id) => `/api/motions/${id}`;
const listMotions = async () => (await (await call('GET', '/api/motions', { headers: { authorization } })).json()).motions;

test('stores, replaces, lists and deletes a motion', async (t) => {
  const headers = { authorization };
  const path = motionPath('contract-test');
  t.after(() => call('DELETE', path, { headers }));

  for (const name of ['wave', 'escaped-text', 'exactly-16-kb']) {
    const body = motionFixture(`valid/${name}`);
    for (let i = 0; i < 2; i++) assert.equal((await call('PUT', path, { headers, body })).status, 200);
    const stored = await call('GET', path, { headers });
    assert.match(stored.headers.get('content-type'), /application\/json/);
    assert.deepEqual(Buffer.from(await stored.arrayBuffer()), body);
    const entry = (await listMotions()).find(({ id }) => id === 'contract-test');
    assert.deepEqual(entry, { id: 'contract-test', name: JSON.parse(body).name });
  }

  for (let i = 0; i < 2; i++) assert.equal((await call('DELETE', path, { headers })).status, 200);
  await assertError(await call('GET', path, { headers }), 404, 'NOT_FOUND');
  assert.ok((await listMotions()).every(({ id }) => id !== 'contract-test'));
});

test('refuses an invalid motion and keeps the stored one', async (t) => {
  const headers = { authorization };
  const path = motionPath('contract-test');
  t.after(() => call('DELETE', path, { headers }));
  const wave = motionFixture('valid/wave');
  await call('PUT', path, { headers, body: wave });
  for (const name of ['empty-file', 'truncated', 'nul-after-end', 'invalid-utf8', 'duplicate-field', 'angle-too-large']) {
    await assertError(await call('PUT', path, { headers, body: motionFixture(`invalid/${name}`) }), 422, 'VALIDATION_ERROR');
  }
  await assertError(await call('PUT', path, { headers, body: motionFixture('invalid/over-16-kb') }), 413, 'TOO_LARGE');
  assert.deepEqual(Buffer.from(await (await call('GET', path, { headers })).arrayBuffer()), wave);
});

test('refuses unexpected motion ids', async () => {
  const headers = { authorization };
  for (const id of ['', 'A', 'a_b', 'a.json', '.upload', '%2e%2e%5ca', 'a%20b', 'x'.repeat(33)]) {
    for (const method of ['GET', 'PUT', 'DELETE']) {
      const body = method === 'PUT' ? motionFixture('valid/wave') : undefined;
      await assertError(await call(method, motionPath(id), { headers, body }), 422, 'VALIDATION_ERROR');
    }
  }
});

async function waitForStatus(isWanted, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const status = await (await call('GET', '/api/status')).json();
    if (isWanted(status)) return status;
    await sleep(20);
  }
  assert.fail('Zeit abgelaufen');
}

test('plays a stored motion to its end', async (t) => {
  const headers = { authorization };
  t.after(() => call('DELETE', motionPath('contract-test'), { headers }));
  await call('PUT', motionPath('contract-test'), { headers, body: motionFixture('valid/repeated') });
  assert.equal((await post('/api/playback', { motion: 'contract-test' }, headers)).status, 200);
  const running = await (await call('GET', '/api/status')).json();
  assert.equal(running.currentMotion, 'contract-test');
  assert.equal(running.currentCommand, '');
  const done = await waitForStatus((status) => status.currentMotion === '', 4000);
  assert.deepEqual(done.angles, [45, 90, 90, 90, 90, 90, 135, 90]);
  assert.equal(done.currentFace, 'happy');
});

test('stops a stored motion without a login and keeps the angles', async (t) => {
  const headers = { authorization };
  t.after(() => call('DELETE', motionPath('contract-test'), { headers }));
  await call('PUT', motionPath('contract-test'), { headers, body: motionFixture('valid/endless') });
  await post('/api/playback', { motion: 'contract-test' }, headers);
  await waitForStatus((status) => status.angles[1] === 0, 5000);
  await post('/api/stop');
  const stopped = await (await call('GET', '/api/status')).json();
  assert.equal(stopped.currentMotion, '');
  await sleep(400);
  assert.deepEqual((await (await call('GET', '/api/status')).json()).angles, stopped.angles);
});

test('a stored motion and a Sesame motion replace each other', async (t) => {
  const headers = { authorization };
  t.after(async () => {
    await post('/api/stop');
    await call('DELETE', motionPath('contract-test'), { headers });
  });
  const current = async () => {
    const { currentMotion, currentCommand } = await (await call('GET', '/api/status')).json();
    return [currentMotion, currentCommand];
  };
  await call('PUT', motionPath('contract-test'), { headers, body: motionFixture('valid/endless') });
  assert.equal((await post('/api/playback', { command: 'dance' }, headers)).status, 200);
  assert.deepEqual(await current(), ['', 'dance']);
  await post('/api/playback', { motion: 'contract-test' }, headers);
  assert.deepEqual(await current(), ['contract-test', '']);
  await post('/api/command', { command: 'dance' }, headers);
  assert.deepEqual(await current(), ['', 'dance']);
});

test('starting a Sesame motion again while it runs does not cancel it', async (t) => {
  t.after(() => post('/api/stop'));
  await post('/api/playback', { command: 'wave' }, { authorization });
  await sleep(300);
  await post('/api/playback', { command: 'wave' }, { authorization });
  await sleep(500);
  assert.equal((await (await call('GET', '/api/status')).json()).currentCommand, 'wave');
});

test('refuses to play what does not exist', async () => {
  const headers = { authorization };
  await assertError(await post('/api/playback', { motion: 'missing' }, headers), 404, 'NOT_FOUND');
  for (const body of ['', '{}', { motion: 1 }, { motion: '../a' }, { command: 'fly' }, { command: 'wave', motion: 'a' }]) {
    await assertError(await post('/api/playback', body, headers), 422, 'VALIDATION_ERROR');
  }
});

test('does not format a storage that works', async () => {
  assert.equal((await (await call('GET', '/api/status')).json()).storageReady, true);
  await assertError(await post('/api/storage/format', '', { authorization }), 409, 'STORAGE_READY');
});

// fetch() würde die Klammern kodieren.
test('does not confuse a literal {} in the path with the previous motion', async (t) => {
  const headers = { authorization };
  t.after(() => call('DELETE', motionPath('contract-test'), { headers }));
  await call('PUT', motionPath('contract-test'), { headers, body: motionFixture('valid/wave') });
  const status = await new Promise((resolve, reject) => {
    const { hostname, port } = new URL(robotUrl);
    request({ hostname, port, path: '/api/motions/{}', method: 'DELETE', headers }, (res) => resolve(res.resume().statusCode)).on('error', reject).end();
  });
  assert.equal(status, 422);
  assert.ok((await listMotions()).some(({ id }) => id === 'contract-test'));
});

test('stores 32 motions, but not one more', async (t) => {
  const headers = { authorization };
  const free = 32 - (await listMotions()).length;
  const ids = Array.from({ length: free }, (_, i) => `contract-test-${i}`);
  t.after(async () => { for (const id of ids) await call('DELETE', motionPath(id), { headers }); });
  const body = motionFixture('valid/wave');
  for (const id of ids) assert.equal((await call('PUT', motionPath(id), { headers, body })).status, 200);
  assert.equal((await listMotions()).length, 32);
  await assertError(await call('PUT', motionPath('one-too-many'), { headers, body }), 409, 'LIMIT_REACHED');
  if (free > 0) assert.equal((await call('PUT', motionPath(ids[0]), { headers, body })).status, 200);
});

// Muss der letzte Test sein: Er sperrt die Anmeldung für 30 Sekunden.
test('locks the login after five wrong passwords, but stop still works', async () => {
  for (let i = 0; i < 5; i++) await assertError(await post('/api/session', { password: 'wrong' }), 401, 'WRONG_PASSWORD');
  await assertError(await post('/api/session', { password }), 429, 'LOCKED');
  assert.equal((await post('/api/stop')).status, 200);
  assert.equal((await call('GET', '/api/wifi', { headers: { authorization } })).status, 200);
});
