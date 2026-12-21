import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHistory } from '../history.js';

test('undoes and redoes step by step', () => {
  const history = createHistory('a');
  history.record('b');
  history.record('c');
  history.undo();
  assert.equal(history.current, 'b');
  history.undo();
  history.undo();
  assert.deepEqual([history.current, history.canUndo, history.canRedo], ['a', false, true]);
  history.redo();
  history.redo();
  history.redo();
  assert.deepEqual([history.current, history.canUndo, history.canRedo], ['c', true, false]);
});

test('a new change after undo drops the undone ones', () => {
  const history = createHistory('a');
  history.record('b');
  history.undo();
  history.record('c');
  assert.equal(history.canRedo, false);
  history.undo();
  assert.equal(history.current, 'a');
});

test('recording the same value is no step', () => {
  const history = createHistory('a');
  history.record('a');
  assert.equal(history.canUndo, false);
});

test('dragging a slider is one step until it is released', () => {
  const history = createHistory(0);
  for (const value of [1, 2, 3]) history.record(value, 'slider');
  history.endStep();
  for (const value of [4, 5]) history.record(value, 'slider');
  history.undo();
  assert.equal(history.current, 3);
  history.undo();
  assert.equal(history.current, 0);
});

test('changes of different things stay separate steps', () => {
  const history = createHistory(0);
  history.record(1, 'left');
  history.record(2, 'right');
  history.undo();
  assert.equal(history.current, 1);
  history.record(3, 'left');
  history.undo();
  assert.equal(history.current, 1);
});

test('keeps at most 200 steps', () => {
  const history = createHistory(0);
  for (let i = 1; i <= 500; i++) history.record(i);
  while (history.canUndo) history.undo();
  assert.equal(history.current, 300);
});
