import { MAX_ANGLE, MAX_POSE_MS, MAX_POSES, MIN_POSE_MS, parseMotion } from './motion.js';

export const STAND_ANGLES = [135, 45, 45, 135, 0, 180, 0, 180];
const NEW_POSE = { angles: STAND_ANGLES, durationMs: 300 };

// Alle Funktionen liefern eine neue Bewegung. Geht die Änderung nicht, kommt dieselbe zurück.

export const createMotion = (name) => ({ version: 1, name, repeat: 1, poses: [NEW_POSE] });

function insertPose(motion, index, pose) {
  return motion.poses.length < MAX_POSES ? { ...motion, poses: motion.poses.toSpliced(index, 0, pose) } : motion;
}

export const addPose = (motion, afterIndex) => insertPose(motion, afterIndex + 1, NEW_POSE);

export const duplicatePose = (motion, index) => insertPose(motion, index + 1, motion.poses[index]);

export function removePose(motion, index) {
  return motion.poses.length > 1 ? { ...motion, poses: motion.poses.toSpliced(index, 1) } : motion;
}

export function movePose(motion, from, to) {
  if (to < 0 || to >= motion.poses.length) return motion;
  return { ...motion, poses: motion.poses.toSpliced(from, 1).toSpliced(to, 0, motion.poses[from]) };
}

const isInteger = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

export function changePose(motion, index, changes) {
  if ('durationMs' in changes && !isInteger(changes.durationMs, MIN_POSE_MS, MAX_POSE_MS)) return motion;
  return { ...motion, poses: motion.poses.with(index, { ...motion.poses[index], ...changes }) };
}

export function setAngle(motion, index, servo, angle) {
  if (!isInteger(angle, 0, MAX_ANGLE) || motion.poses[index].angles[servo] === angle) return motion;
  return changePose(motion, index, { angles: motion.poses[index].angles.with(servo, angle) });
}

/** Macht aus einer Eingabe einen gültigen Namen, sonst null. */
export function normalizeName(text) {
  const name = text.trim();
  try {
    return parseMotion(new TextEncoder().encode(JSON.stringify(createMotion(name)))).name;
  } catch {
    return null;
  }
}
