import { createHistory } from './history.js';

/** Die geöffnete Bewegung mit Verlauf und ausgewählter Pose. onChange meldet jede Änderung daran. */
export function createDraft(motion, onChange) {
  let history = createHistory(motion);
  let selected = 0;

  function select(index) {
    selected = Math.max(0, Math.min(index, history.current.poses.length - 1));
  }

  // Beim Zurücknehmen soll man sehen, was sich geändert hat.
  function step(direction) {
    const before = history.current.poses;
    history[direction]();
    const after = history.current.poses;
    const changed = Array.from({ length: Math.max(before.length, after.length) }).findIndex((_, i) => before[i] !== after[i]);
    select(changed < 0 ? selected : changed);
    onChange();
  }

  return {
    get motion() { return history.current; },
    get pose() { return history.current.poses[selected]; },
    get selected() { return selected; },
    get canUndo() { return history.canUndo; },
    get canRedo() { return history.canRedo; },
    select(index) {
      select(index);
      onChange();
    },
    /** select: danach ausgewählte Pose. step: siehe history.record(). */
    edit(next, { select: index = selected, step: stepName } = {}) {
      if (next === history.current) return;
      history.record(next, stepName);
      select(index);
      onChange();
    },
    endStep: () => history.endStep(),
    undo: () => step('undo'),
    redo: () => step('redo'),
    open(next) {
      history = createHistory(next);
      selected = 0;
      onChange();
    },
  };
}
