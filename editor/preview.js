import { motionCommands, SERVO_GAP_MS } from './playback.js';

// Im Hintergrund ruft der Browser keine Bilder ab. Danach geht es dort weiter, statt alles nachzuholen.
const MAX_FRAME_MS = 100;

/**
 * Spielt eine Bewegung im Browser ab, mit denselben Servo-Befehlen wie auf dem Roboter.
 * onShow(pose, winkel) meldet jede Änderung, onEnd() das Ende von selbst.
 */
export function createPreview({ onShow, onEnd, requestFrame = window.requestAnimationFrame.bind(window) }) {
  let run = null;

  function step(current, nowMs) {
    if (run !== current) return; // angehalten oder neu gestartet
    current.elapsedMs += Math.min(nowMs - (current.previousMs ?? nowMs), MAX_FRAME_MS);
    current.previousMs = nowMs;
    let hasChanged = false;
    while (current.next.timeMs <= current.elapsedMs) {
      const { type, index, servo, angle } = current.next;
      if (type === 'end') {
        run = null;
        break;
      }
      if (type === 'pose') current.pose = index;
      if (type === 'servo') current.angles[servo] = angle;
      hasChanged = true;
      current.next = current.commands.next().value;
    }
    if (hasChanged) onShow(current.pose, [...current.angles]);
    if (run) requestFrame((ms) => step(current, ms));
    else onEnd();
  }

  return {
    get isPlaying() { return run !== null; },
    /** startAngles: Stellung, aus der die Servos losfahren. */
    play(motion, startAngles) {
      const commands = motionCommands(motion, SERVO_GAP_MS);
      const current = { commands, next: commands.next().value, angles: [...startAngles], elapsedMs: 0 };
      run = current;
      requestFrame((ms) => step(current, ms));
    },
    stop() {
      run = null;
    },
  };
}
