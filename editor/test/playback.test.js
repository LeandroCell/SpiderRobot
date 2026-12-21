import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseMotion } from '../motion.js';
import { motionCommands, poseDurations } from '../playback.js';

const FIXTURES = new URL('../../fixtures/', import.meta.url);
const readMotion = (name) => parseMotion(readFileSync(new URL(`motions/valid/${name}.json`, FIXTURES)));

function describe({ timeMs, type, servo, angle, face }) {
  if (type === 'servo') return `${timeMs} servo ${servo} ${angle}`;
  return type === 'face' ? `${timeMs} face ${face}` : `${timeMs} end`;
}

// Dieselben Abläufe prüft firmware/test/motion-player-test.cpp.
for (const file of readdirSync(new URL('motions/valid/', FIXTURES))) {
  const name = file.replace('.json', '');
  test(`plays ${name} as expected`, () => {
    const [gap, ...expected] = readFileSync(new URL(`playback/${name}.txt`, FIXTURES), 'utf8').trim().split('\n');
    const commands = motionCommands(readMotion(name), Number(gap.split(' ')[1])).filter(({ type }) => type !== 'pose');
    assert.deepEqual([...commands.take(expected.length)].map(describe), expected);
    if (expected.at(-1).endsWith('end')) assert.equal(commands.next().done, true);
  });
}

test('announces every pose, even when nothing moves', () => {
  const poses = [...motionCommands(readMotion('repeated'), 20)].filter(({ type }) => type === 'pose');
  assert.deepEqual(poses.map(({ timeMs, index }) => [timeMs, index]), [[0, 0], [500, 1], [800, 0], [1300, 1]]);
  // Diese Bewegung hat nur eine Pose: Nach dem ersten Durchlauf bewegt sich nichts mehr.
  const events = [...motionCommands(readMotion('smallest-values'), 20).take(1000)];
  assert.equal(events.at(-1).type, 'pose');
});

test('tells how long each pose really takes, including the servo pauses', () => {
  const poses = [{ angles: Array(8).fill(90), durationMs: 20 }, { angles: Array(8).fill(90), durationMs: 20 }, { angles: Array(8).fill(90).with(0, 1).with(1, 1), durationMs: 20 }];
  assert.deepEqual(poseDurations({ version: 1, name: 'x', repeat: 0, poses }, 20), [160, 20, 40]);
});
