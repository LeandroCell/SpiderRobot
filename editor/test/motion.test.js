import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MotionFormatError, parseMotion } from '../motion.js';

const FIXTURES = new URL('../../fixtures/motions/', import.meta.url);
const read = (path) => readFileSync(new URL(path, FIXTURES));

// Dieselben Dateien prüft firmware/test/motion-format-test.cpp.
for (const file of readdirSync(new URL('valid/', FIXTURES))) {
  test(`accepts ${file}`, () => {
    parseMotion(read(`valid/${file}`));
  });
}

for (const file of readdirSync(new URL('invalid/', FIXTURES))) {
  test(`rejects ${file}`, () => {
    assert.throws(() => parseMotion(read(`invalid/${file}`)), MotionFormatError);
  });
}

test('returns all values of a motion', () => {
  assert.deepEqual(parseMotion(read('valid/wave.json')), {
    version: 1,
    name: 'Winken',
    repeat: 3,
    poses: [
      { angles: [135, 45, 45, 135, 0, 180, 0, 180], durationMs: 300, face: 'happy' },
      { angles: [135, 45, 45, 135, 0, 180, 90, 100], durationMs: 250 },
    ],
  });
});

test('decodes escaped text', () => {
  const motion = parseMotion(read('valid/escaped-text.json'));
  assert.equal(motion.name, '"\\/ ä€🕷');
  assert.equal(motion.poses[0].face, 'happy');
});

test('says which pose is wrong', () => {
  const motion = parseMotion(read('valid/wave.json'));
  motion.poses[1].angles[0] = 181;
  assert.throws(() => parseMotion(new TextEncoder().encode(JSON.stringify(motion))), /Pose 2: .*180/);
});
