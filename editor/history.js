const MAX_STEPS = 200;

/** Verlauf unveränderlicher Werte. Wer einen Wert ändern will, übergibt record() einen neuen. */
export function createHistory(initial) {
  const past = [];
  let current = initial;
  let future = [];
  let openStep; // Kennung einer Änderung, die noch läuft, etwa beim Ziehen eines Reglers

  return {
    get current() { return current; },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    /** Aufeinanderfolgende Änderungen mit derselben Kennung bilden einen Schritt, bis endStep() kommt. */
    record(value, step) {
      if (value === current) return;
      if (step === undefined || step !== openStep) {
        past.push(current);
        if (past.length > MAX_STEPS) past.shift();
      }
      current = value;
      future = [];
      openStep = step;
    },
    endStep() {
      openStep = undefined;
    },
    undo() {
      if (past.length === 0) return;
      future.push(current);
      current = past.pop();
      openStep = undefined;
    },
    redo() {
      if (future.length === 0) return;
      past.push(current);
      current = future.pop();
      openStep = undefined;
    },
  };
}
