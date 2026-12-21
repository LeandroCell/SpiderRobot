import { MAX_ANGLE, MAX_POSE_MS, MIN_POSE_MS } from './motion.js';
import { SERVO_NAMES } from './robot-client.js';
import { LEGS } from './robot-pose.js';

function createInput(attributes) {
  const input = document.createElement('input');
  for (const [key, value] of Object.entries(attributes)) input.setAttribute(key, value);
  return input;
}

/** Schreibt nur bei Unterschied, sonst würde aus „05“ beim Tippen sofort „5“. */
function showValue(input, value) {
  if (input.valueAsNumber !== value) input.value = value;
}

/**
 * Winkel und Dauer der ausgewählten Pose. onAngle(servo, winkel) und onDuration(ms) melden jede Eingabe,
 * auch ungültige. onDone meldet, dass eine Eingabe abgeschlossen ist. onLeg nennt das Bein mit dem Fokus.
 */
export function createPosePanel({ onAngle, onDuration, onDone, onLeg }) {
  const title = document.querySelector('#pose-title');
  const legs = document.querySelector('#legs');
  const duration = document.querySelector('#duration');
  const durationNote = document.querySelector('#duration-note');
  const face = document.querySelector('#pose-face');
  const inputs = []; // je Servo [Regler, Zahlenfeld]
  let shown = null;

  /** Nach der Eingabe steht im Feld wieder, was wirklich gilt. */
  function finishOnChange(input, currentValue) {
    input.addEventListener('change', () => {
      onDone();
      input.value = currentValue();
    });
  }

  function createJoint(servo, joint, leg, isMirrored) {
    const row = document.createElement('div');
    row.className = 'joint';
    const label = document.createElement('span');
    label.textContent = `${joint} `;
    const servoName = document.createElement('span');
    servoName.className = 'number secondary';
    servoName.textContent = SERVO_NAMES[servo];
    label.append(servoName);
    const ariaLabel = `${leg}, ${joint}`;
    const slider = createInput({ type: 'range', min: 0, max: MAX_ANGLE, 'aria-label': `${ariaLabel}, Regler` });
    // So führt nach rechts ziehen bei jedem Bein nach vorn oder oben, obwohl die Servos gespiegelt sitzen.
    if (isMirrored) slider.dir = 'rtl';
    const number = createInput({ type: 'number', min: 0, max: MAX_ANGLE, step: 1, required: '', 'aria-label': `${ariaLabel}, Grad` });
    inputs[servo] = [slider, number];
    for (const input of inputs[servo]) {
      input.addEventListener('input', () => onAngle(servo, input.valueAsNumber));
      finishOnChange(input, () => shown.angles[servo]);
    }
    row.append(label, slider, number);
    return row;
  }

  LEGS.forEach(({ name, hip, knee, side, end }, index) => {
    const group = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = name;
    group.append(legend, createJoint(hip, 'Hüfte', name, side < 0), createJoint(knee, 'Knie', name, side === end));
    group.addEventListener('focusin', () => onLeg(index));
    group.addEventListener('focusout', () => onLeg(undefined));
    legs.append(group);
  });

  Object.assign(duration, { min: MIN_POSE_MS, max: MAX_POSE_MS });
  duration.addEventListener('input', () => onDuration(duration.valueAsNumber));
  finishOnChange(duration, () => shown.durationMs);

  return {
    /** realMs: so lange dauert die Pose mit den Pausen zwischen den Servos. */
    show(pose, index, count, realMs, isReadOnly) {
      shown = pose;
      title.textContent = `Pose ${index + 1} von ${count}`;
      pose.angles.forEach((angle, servo) => inputs[servo].forEach((input) => showValue(input, angle)));
      for (const input of [duration, ...inputs.flat()]) input.disabled = isReadOnly;
      showValue(duration, pose.durationMs);
      durationNote.textContent = realMs > pose.durationMs ? `Dauert ${realMs} ms, weil die Servos nacheinander starten.` : '';
      face.textContent = pose.face ? `Gesicht: ${pose.face}` : '';
    },
  };
}
