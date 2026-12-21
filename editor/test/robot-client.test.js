import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRobotClient } from '../robot-client.js';

const status = {
  firmwareVersion: '0.1.0', freeHeapBytes: 1, angles: Array(8).fill(null),
  currentCommand: '', currentFace: 'rest', networkConnected: false, apIP: '192.168.4.1',
};
function memoryStorage(token = null) {
  return { getItem: () => token, setItem: (key, value) => { token = value; }, removeItem: () => { token = null; } };
}
const clientAnswering = (response, storage = memoryStorage()) => createRobotClient({ fetch: async () => response, storage });

test('returns the robot status', async () => {
  assert.deepEqual(await clientAnswering(Response.json(status)).getStatus(), status);
});

test('rejects an error response', async () => {
  await assert.rejects(clientAnswering(Response.json({}, { status: 502 })).getStatus(), /502/);
});

test('rejects a status without eight valid angles', async () => {
  for (const angles of [undefined, [], Array(8).fill('90'), Array(8).fill(181)]) {
    await assert.rejects(clientAnswering(Response.json({ ...status, angles })).getStatus(), /Status/);
  }
});

test('sends the token after login and forgets it when the robot refuses it', async () => {
  const sent = [];
  const answers = [Response.json({ token: 'abc' }), Response.json({}), Response.json({ error: { code: 'UNAUTHORIZED', message: 'x' } }, { status: 401 })];
  const robot = createRobotClient({
    storage: memoryStorage(),
    fetch: async (path, { headers }) => { sent.push(headers.authorization); return answers.shift(); },
  });
  await robot.login('secret');
  await robot.getWifi();
  await assert.rejects(robot.getWifi(), { code: 'UNAUTHORIZED' });
  assert.deepEqual(sent, [undefined, 'Bearer abc', 'Bearer abc']);
  assert.equal(robot.isLoggedIn, false);
});

test('forgets the login on logout, even when the robot is unreachable', async () => {
  const robot = createRobotClient({ storage: memoryStorage('abc'), fetch: async () => { throw new TypeError('offline'); } });
  await assert.rejects(robot.logout(), TypeError);
  assert.equal(robot.isLoggedIn, false);
});

test('keeps an existing login when a new password is wrong', async () => {
  const answer = Response.json({ error: { code: 'WRONG_PASSWORD', message: 'Passwort ist falsch' } }, { status: 401 });
  const robot = clientAnswering(answer, memoryStorage('abc'));
  await assert.rejects(robot.login('wrong'), /Passwort ist falsch/);
  assert.equal(robot.isLoggedIn, true);
});
