import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPreview } from '../preview.js';

const pose = (angle, durationMs) => ({ angles: Array(8).fill(angle), durationMs });
const motion = (repeat, ...poses) => ({ version: 1, name: 'Test', repeat, poses });

/** Vorschau mit einer Uhr, die nur frame(ms) weiterstellt. */
function setUp() {
  const log = { shown: [], ends: 0 };
  let next = null;
  let nowMs = 1000;
  const preview = createPreview({
    onShow: (index, angles) => log.shown.push([index, ...angles]),
    onEnd: () => log.ends++,
    requestFrame: (callback) => { next = callback; },
  });
  const frame = (ms) => {
    nowMs += ms;
    const callback = next;
    next = null;
    callback?.(nowMs);
  };
  return { preview, log, frame, isWaiting: () => next !== null };
}

test('moves one servo after the other, like the robot', () => {
  const { preview, log, frame } = setUp();
  preview.play(motion(1, pose(10, 300)), Array(8).fill(90));
  frame(0);
  assert.deepEqual(log.shown.at(-1), [0, 10, 90, 90, 90, 90, 90, 90, 90]);
  frame(45);
  assert.deepEqual(log.shown.at(-1), [0, 10, 10, 10, 90, 90, 90, 90, 90]);
  frame(95);
  assert.deepEqual(log.shown.at(-1), [0, ...Array(8).fill(10)]);
});

test('shows every pose on time and ends', () => {
  const { preview, log, frame, isWaiting } = setUp();
  preview.play(motion(2, pose(10, 200), pose(20, 200)), Array(8).fill(90));
  const poseAt = {};
  frame(0);
  for (let ms = 20; ms <= 800; ms += 20) {
    frame(20);
    poseAt[ms] = log.shown.at(-1)[0];
  }
  assert.deepEqual([poseAt[180], poseAt[200], poseAt[400], poseAt[600]], [0, 1, 0, 1]);
  assert.deepEqual([log.ends, preview.isPlaying, isWaiting()], [1, false, false]);
});

test('an endless motion runs until it is stopped, without reporting an end', () => {
  const { preview, log, frame, isWaiting } = setUp();
  preview.play(motion(0, pose(10, 20), pose(20, 20)), Array(8).fill(90));
  for (let i = 0; i < 1000; i++) frame(16);
  assert.equal(preview.isPlaying, true);
  preview.stop();
  const count = log.shown.length;
  frame(16);
  assert.deepEqual([log.shown.length, log.ends, isWaiting()], [count, 0, false]);
});

test('continues where it was after the tab was in the background', () => {
  const { preview, log, frame } = setUp();
  preview.play(motion(0, pose(10, 5000), pose(20, 5000)), Array(8).fill(90));
  frame(0);
  frame(3_600_000);
  assert.equal(log.shown.at(-1)[0], 0);
});

test('playing again starts over', () => {
  const { preview, log, frame } = setUp();
  preview.play(motion(1, pose(10, 200), pose(20, 200)), Array(8).fill(90));
  frame(0);
  for (let i = 0; i < 20; i++) frame(16);
  assert.equal(log.shown.at(-1)[0], 1);
  preview.play(motion(1, pose(30, 200)), Array(8).fill(90));
  frame(16);
  assert.deepEqual(log.shown.at(-1).slice(0, 2), [0, 30]);
});
