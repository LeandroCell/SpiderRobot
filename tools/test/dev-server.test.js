import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { after, test } from 'node:test';
import { createDevServer } from '../dev-server.mjs';

const servers = [];
after(() => servers.forEach((server) => server.close()));

async function listen(server) {
  servers.push(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

// fetch() würde ".." schon vor dem Senden auflösen.
function rawStatus(baseUrl, path) {
  return new Promise((resolve, reject) => {
    const { hostname, port } = new URL(baseUrl);
    request({ hostname, port, path }, (res) => resolve(res.resume().statusCode)).on('error', reject).end();
  });
}

test('serves the editor page', async () => {
  const response = await fetch(await listen(createDevServer()));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
});

test('simulated robot reports its status in the firmware format', async () => {
  const response = await fetch(`${await listen(createDevServer())}/api/status`);
  const status = await response.json();
  assert.deepEqual(Object.keys(status).sort(), [
    'angles', 'apIP', 'currentCommand', 'currentFace', 'firmwareVersion', 'freeHeapBytes', 'networkConnected',
  ]);
  assert.equal(status.angles.length, 8);
});

test('unknown paths answer 404, API paths as JSON error', async () => {
  const url = await listen(createDevServer());
  assert.equal((await fetch(`${url}/missing.js`)).status, 404);
  const response = await fetch(`${url}/api/missing`);
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error.code, 'NOT_FOUND');
});

test('does not serve files outside the editor folder', async () => {
  const url = await listen(createDevServer());
  for (const path of ['/../package.json', '/%2e%2e/package.json', '/..%5cpackage.json', '/%']) {
    assert.equal(await rawStatus(url, path), 404, path);
  }
});

test('forwards API calls to a real robot when one is given', async () => {
  const robotUrl = await listen(createServer((req, res) => res.end(`robot got ${req.method} ${req.url}`)));
  const url = await listen(createDevServer({ robotUrl }));
  assert.equal(await (await fetch(`${url}/api/status`)).text(), 'robot got GET /api/status');
});

test('answers 502 when the real robot is unreachable', async () => {
  const url = await listen(createDevServer({ robotUrl: 'http://127.0.0.1:1' }));
  const response = await fetch(`${url}/api/status`);
  assert.equal(response.status, 502);
  assert.equal((await response.json()).error.code, 'ROBOT_UNREACHABLE');
});
