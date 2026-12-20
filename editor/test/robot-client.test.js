import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRobotClient } from '../robot-client.js';

const status = {
  firmwareVersion: '0.1.0', freeHeapBytes: 1, angles: Array(8).fill(null),
  currentCommand: '', currentFace: 'rest', networkConnected: false, apIP: '192.168.4.1',
};
const clientAnswering = (response) => createRobotClient({ fetch: async () => response });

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
