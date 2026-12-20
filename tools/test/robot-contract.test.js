// Diese Regeln gelten für den simulierten und den echten Roboter:
// ROBOT_URL=http://spider-robot.local npm run test:robot
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { after, before, test } from 'node:test';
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
after(() => server?.close());

function call(method, path, { body, headers } = {}) {
  return fetch(new URL(path, robotUrl), {
    method, headers, redirect: 'manual', body: typeof body === 'object' ? JSON.stringify(body) : body,
    signal: AbortSignal.timeout(10_000),
  });
}
const post = (path, body, headers) => call('POST', path, { body, headers });

async function assertError(response, status, code) {
  assert.equal(response.status, status);
  assert.equal((await response.json()).error.code, code);
}

const PROTECTED = [
  ['POST', '/api/command'], ['GET', '/api/wifi'], ['GET', '/api/wifi/scan'], ['PUT', '/api/wifi'],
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
  const body = Buffer.alloc(4096, 0xe9).toString('latin1');
  await assertError(await post('/api/firmware', body, { authorization }), 422, 'VALIDATION_ERROR');
  const wrong = { authorization, 'x-firmware-sha256': '0'.repeat(64) };
  await assertError(await post('/api/firmware', body, wrong), 422, 'INVALID_FIRMWARE');
  assert.equal((await (await call('GET', '/api/status')).json()).buildId, before);
});

// Muss der letzte Test sein: Er sperrt die Anmeldung für 30 Sekunden.
test('locks the login after five wrong passwords, but stop still works', async () => {
  for (let i = 0; i < 5; i++) await assertError(await post('/api/session', { password: 'wrong' }), 401, 'WRONG_PASSWORD');
  await assertError(await post('/api/session', { password }), 429, 'LOCKED');
  assert.equal((await post('/api/stop')).status, 200);
  assert.equal((await call('GET', '/api/wifi', { headers: { authorization } })).status, 200);
});
