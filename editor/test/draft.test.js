import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDraft } from '../draft.js';
import { addPose, changePose, removePose } from '../motion-edit.js';

const pose = (angle) => ({ angles: Array(8).fill(angle), durationMs: 100 });
const motion = { version: 1, name: 'Test', repeat: 1, poses: [pose(1), pose(2), pose(3)] };

test('tells about every change and selects a pose on request', () => {
  let changes = 0;
  const draft = createDraft(motion, () => changes++);
  draft.edit(addPose(draft.motion, 0), { select: 1 });
  assert.deepEqual([draft.motion.poses.length, draft.selected, changes], [4, 1, 1]);
  draft.edit(draft.motion);
  assert.equal(changes, 1);
});

test('undo and redo show the pose that changed', () => {
  const draft = createDraft(motion, () => {});
  draft.edit(changePose(draft.motion, 2, { durationMs: 500 }));
  draft.select(0);
  draft.undo();
  assert.deepEqual([draft.selected, draft.motion.poses[2].durationMs], [2, 100]);
  draft.select(0);
  draft.redo();
  assert.deepEqual([draft.selected, draft.motion.poses[2].durationMs], [2, 500]);
});

test('the selection always stays inside the motion', () => {
  const draft = createDraft(motion, () => {});
  draft.select(2);
  draft.edit(removePose(draft.motion, 2));
  assert.equal(draft.selected, 1);
  draft.undo();
  assert.equal(draft.selected, 2);
  draft.redo();
  assert.equal(draft.selected, 1);
  draft.select(99);
  assert.equal(draft.selected, 1);
});

test('keeps the selection when only the name changes', () => {
  const draft = createDraft(motion, () => {});
  draft.select(1);
  draft.edit({ ...draft.motion, name: 'Neu' });
  draft.undo();
  assert.deepEqual([draft.motion.name, draft.selected], ['Test', 1]);
});

test('opening another motion starts a new history', () => {
  const draft = createDraft(motion, () => {});
  draft.edit({ ...draft.motion, name: 'Neu' });
  draft.select(2);
  draft.open({ ...motion, poses: [pose(9)] });
  assert.deepEqual([draft.canUndo, draft.selected, draft.motion.poses[0].angles[0]], [false, 0, 9]);
});
