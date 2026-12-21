import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addPose, changePose, createMotion, duplicatePose, movePose, normalizeName, removePose, setAngle, STAND_ANGLES,
} from '../motion-edit.js';
import { MAX_POSES, parseMotion } from '../motion.js';

const pose = (angle, extra = {}) => ({ angles: Array(8).fill(angle), durationMs: 100, ...extra });
const motion = (...poses) => ({ version: 1, name: 'Test', repeat: 1, poses });
const firstAngles = ({ poses }) => poses.map(({ angles }) => angles[0]);

test('a new motion is valid and starts standing', () => {
  const created = createMotion('Neu');
  parseMotion(new TextEncoder().encode(JSON.stringify(created)));
  assert.deepEqual(created.poses.map(({ angles }) => angles), [STAND_ANGLES]);
});

test('adds a standing pose after the given one', () => {
  const { poses } = addPose(motion(pose(1), pose(2)), 0);
  assert.deepEqual(poses.map(({ angles }) => angles[0]), [1, STAND_ANGLES[0], 2]);
});

test('duplicates a pose with everything it contains', () => {
  const { poses } = duplicatePose(motion(pose(1, { face: 'happy' }), pose(2)), 0);
  assert.deepEqual(poses, [pose(1, { face: 'happy' }), pose(1, { face: 'happy' }), pose(2)]);
});

test('never exceeds the largest number of poses', () => {
  const full = motion(...Array.from({ length: MAX_POSES }, () => pose(1)));
  assert.equal(addPose(full, 0), full);
  assert.equal(duplicatePose(full, 0), full);
});

test('moves a pose and stays inside the motion', () => {
  const three = motion(pose(1), pose(2), pose(3));
  assert.deepEqual(firstAngles(movePose(three, 0, 1)), [2, 1, 3]);
  assert.deepEqual(firstAngles(movePose(three, 2, 0)), [3, 1, 2]);
  assert.equal(movePose(three, 0, -1), three);
  assert.equal(movePose(three, 2, 3), three);
});

test('removes a pose but keeps the last one', () => {
  assert.deepEqual(firstAngles(removePose(motion(pose(1), pose(2)), 0)), [2]);
  const single = motion(pose(1));
  assert.equal(removePose(single, 0), single);
});

test('changes one angle or duration without touching the original', () => {
  const before = motion(pose(1), pose(2));
  assert.deepEqual(setAngle(before, 1, 3, 90).poses[1].angles, [2, 2, 2, 90, 2, 2, 2, 2]);
  assert.equal(changePose(before, 0, { durationMs: 500 }).poses[0].durationMs, 500);
  assert.deepEqual(before, motion(pose(1), pose(2)));
});

test('refuses values the robot would refuse', () => {
  const before = motion(pose(1));
  for (const angle of [-1, 181, 1.5, NaN]) assert.equal(setAngle(before, 0, 0, angle), before);
  for (const durationMs of [19, 10_001, 20.5, NaN]) assert.equal(changePose(before, 0, { durationMs }), before);
});

test('turns typed text into a valid name or null', () => {
  assert.equal(normalizeName('  Winken  '), 'Winken');
  assert.equal(normalizeName('   '), null);
  assert.equal(normalizeName('a\u0007'), null);
  assert.equal(normalizeName('🕷'.repeat(40)), '🕷'.repeat(40));
  assert.equal(normalizeName('🕷'.repeat(41)), null);
});
