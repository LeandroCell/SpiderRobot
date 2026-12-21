import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { after, test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { deployEditor, deployFirmware, login } from '../deploy.mjs';
import { createFakeRobot, FAKE_PASSWORD } from '../fake-robot.mjs';

const servers = [];
after(() => servers.forEach((server) => server.close()));

async function listen(handler) {
  const server = createServer(handler);
  servers.push(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

function firmware(buildId) {
  const image = Buffer.alloc(2048);
  image[0] = 0xe9;
  Buffer.from(buildId, 'hex').copy(image, 0xb0);
  return image;
}

test('uploads every editor file compressed, the start page last', async () => {
  const robot = createFakeRobot();
  const url = await listen(robot);
  const names = await deployEditor(url, await login(url, FAKE_PASSWORD));
  assert.equal(names.at(-1), 'index.html');
  assert.deepEqual([...robot.files.keys()], names.map((name) => `${name}.gz`));
  assert.ok(['templates.json', 'three.core.js', 'plex-sans-regular.woff2'].every((name) => names.includes(name)));
  assert.match(gunzipSync(robot.files.get('index.html.gz')).toString(), /<title>SpiderRobot/);
});

test('a second attempt completes an interrupted editor upload', async () => {
  const robot = createFakeRobot();
  let uploads = 0;
  const url = await listen((req, res) => (req.method === 'PUT' && ++uploads === 2 ? res.destroy() : robot(req, res)));
  const headers = await login(url, FAKE_PASSWORD);
  await assert.rejects(deployEditor(url, headers), /Keine Verbindung/);
  assert.ok(!robot.files.has('index.html.gz'));
  const names = await deployEditor(url, headers);
  assert.equal(robot.files.size, names.length);
});

test('reports success once the new firmware is running', async () => {
  const url = await listen(createFakeRobot());
  const headers = await login(url, FAKE_PASSWORD);
  assert.equal(await deployFirmware(url, headers, firmware('0123456789abcdef')), '0123456789abcdef');
});

test('reports when the robot went back to the old firmware', async () => {
  const url = await listen((req, res) => {
    req.resume();
    res.end(JSON.stringify({ ok: true, token: 'x', buildId: 'old' }));
  });
  await assert.rejects(deployFirmware(url, {}, firmware('0123456789abcdef'), { restartTimeoutMs: 50 }), /wieder mit der alten/);
});

test('refuses files that are not firmware and wrong passwords', async () => {
  const url = await listen(createFakeRobot());
  await assert.rejects(deployFirmware(url, {}, Buffer.alloc(2048)), /keine Firmware-Datei/);
  await assert.rejects(login(url, 'wrong'), /Passwort ist falsch/);
});

test('ships Three.js unchanged, exactly the version from package.json', async () => {
  for (const name of ['three.module.js', 'three.core.js']) {
    const [ours, original] = await Promise.all([
      readFile(new URL(`../../editor/${name}`, import.meta.url), 'utf8'),
      readFile(new URL(`../../node_modules/three/build/${name}`, import.meta.url), 'utf8'),
    ]);
    assert.ok(ours === original, name);
  }
});
