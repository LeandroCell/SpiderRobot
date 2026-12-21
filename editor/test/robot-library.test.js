import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { afterEach, beforeEach, test } from 'node:test';
import { createFakeRobot, FAKE_PASSWORD } from '../../tools/fake-robot.mjs';
import { createLibrary } from '../library.js';
import { createMotion } from '../motion-edit.js';
import { createRobotClient } from '../robot-client.js';
import { createRobotLibrary } from '../robot-library.js';

function memoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

let fakeRobot;
let server;
beforeEach(async () => {
  fakeRobot = createFakeRobot();
  server = createServer(fakeRobot);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
});
afterEach(() => {
  server.closeAllConnections();
  server.close();
});

/** Ein Gerät mit eigenem Browser-Speicher, angemeldet am gemeinsamen Roboter. */
async function createDevice() {
  const storage = memoryStorage();
  const url = `http://127.0.0.1:${server.address().port}`;
  const robot = createRobotClient({ storage, fetch: (path, options) => fetch(url + path, options) });
  await robot.login(FAKE_PASSWORD);
  const library = createLibrary(storage);
  return { robot, library, robotLibrary: createRobotLibrary({ robot, library }) };
}

const changed = (motion, durationMs) => ({ ...motion, poses: [{ ...motion.poses[0], durationMs }] });
const wave = createMotion('Winken');

test('uploads a motion and replaces its own older version without asking', async () => {
  const { robot, library, robotLibrary } = await createDevice();
  const id = library.add(wave);
  assert.equal(await robotLibrary.upload(id), true);
  assert.deepEqual(await robot.listMotions(), [{ id, name: 'Winken' }]);
  library.save(id, changed(wave, 500));
  assert.equal(await robotLibrary.upload(id), true);
  assert.deepEqual(await robot.getMotion(id), changed(wave, 500));
});

test('does not replace what another device stored meanwhile, unless told to', async () => {
  const [mine, theirs] = [await createDevice(), await createDevice()];
  const id = mine.library.add(wave);
  await mine.robotLibrary.upload(id);
  assert.equal(await theirs.robotLibrary.download(id), id);
  theirs.library.save(id, changed(wave, 700));
  assert.equal(await theirs.robotLibrary.upload(id), true);

  mine.library.save(id, changed(wave, 900));
  assert.equal(await mine.robotLibrary.upload(id), false);
  assert.deepEqual(await mine.robot.getMotion(id), changed(wave, 700));
  assert.equal(await mine.robotLibrary.upload(id, { replace: true }), true);
  assert.deepEqual(await mine.robot.getMotion(id), changed(wave, 900));
});

test('takes over a newer version from the robot when nothing changed here', async () => {
  const [mine, theirs] = [await createDevice(), await createDevice()];
  const id = mine.library.add(wave);
  await mine.robotLibrary.upload(id);
  await theirs.robotLibrary.download(id);
  theirs.library.save(id, changed(wave, 700));
  await theirs.robotLibrary.upload(id);
  assert.equal(await mine.robotLibrary.download(id), id);
  assert.deepEqual(mine.library.get(id), changed(wave, 700));
});

test('keeps both versions when both sides changed', async () => {
  const [mine, theirs] = [await createDevice(), await createDevice()];
  const id = mine.library.add(wave);
  await mine.robotLibrary.upload(id);
  await theirs.robotLibrary.download(id);
  theirs.library.save(id, changed(wave, 700));
  await theirs.robotLibrary.upload(id);
  mine.library.save(id, changed(wave, 900));

  const copyId = await mine.robotLibrary.download(id);
  assert.notEqual(copyId, id);
  assert.deepEqual(mine.library.get(id), changed(wave, 900));
  assert.deepEqual(mine.library.get(copyId), { ...changed(wave, 700), name: 'Winken 2' });
});

test('replaces a damaged file on the robot and refuses to open it', async () => {
  const { robot, library, robotLibrary } = await createDevice();
  const id = library.add(wave);
  fakeRobot.motions.set(id, Buffer.from('{"version":1'));
  assert.deepEqual(await robot.listMotions(), [{ id, name: null }]);
  await assert.rejects(robotLibrary.download(id), /beschädigt/);
  assert.equal(await robotLibrary.upload(id), true);
  assert.deepEqual(await robot.getMotion(id), wave);
});

test('brings a motion removed from the robot back', async () => {
  const { robot, library, robotLibrary } = await createDevice();
  const id = library.add(wave);
  await robotLibrary.upload(id);
  const restore = await robotLibrary.remove(id);
  assert.deepEqual(await robot.listMotions(), []);
  await restore();
  assert.deepEqual(await robot.getMotion(id), wave);
});

test('passes on why the robot refused', async () => {
  const { robot, library, robotLibrary } = await createDevice();
  for (let i = 0; i < 32; i++) await robot.saveMotion(`voll-${i}`, wave);
  await assert.rejects(robotLibrary.upload(library.add(wave)), { code: 'LIMIT_REACHED' });
});
