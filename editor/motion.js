import { SERVO_NAMES } from './robot-client.js';

// Gleiche Regeln wie in firmware/spider-robot/motion-format.h.
export const MAX_MOTION_BYTES = 16 * 1024;
export const MAX_POSES = 64;
export const MAX_NAME_LENGTH = 40; // Unicode-Zeichen
export const MAX_REPEAT = 100; // 0 heißt: bis zum Stopp
export const MAX_ANGLE = 180;
export const MIN_POSE_MS = 20;
export const MAX_POSE_MS = 10_000;

const FACE_ID = /^[a-z0-9_-]{1,32}$/;
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/;

/** Die Datei ist keine gültige Bewegung. message ist für Menschen. */
export class MotionFormatError extends Error {}

function check(condition, message) {
  if (!condition) throw new MotionFormatError(message);
}

function checkFields(value, required, optional, where) {
  check(value !== null && typeof value === 'object' && !Array.isArray(value), `${where}: Objekt erwartet`);
  for (const key of required) check(Object.hasOwn(value, key), `${where}: „${key}“ fehlt`);
  for (const key of Object.keys(value)) {
    check(required.includes(key) || optional.includes(key), `${where}: unbekanntes Feld „${key}“`);
  }
}

function checkInteger(value, min, max, what) {
  check(Number.isInteger(value) && value >= min && value <= max, `${what} muss eine ganze Zahl von ${min} bis ${max} sein`);
}

function checkPose(pose, where) {
  checkFields(pose, ['angles', 'durationMs'], ['face'], where);
  check(Array.isArray(pose.angles) && pose.angles.length === SERVO_NAMES.length, `${where}: genau ${SERVO_NAMES.length} Winkel erwartet`);
  pose.angles.forEach((angle, i) => checkInteger(angle, 0, MAX_ANGLE, `${where}: Winkel ${SERVO_NAMES[i]}`));
  checkInteger(pose.durationMs, MIN_POSE_MS, MAX_POSE_MS, `${where}: Dauer`);
  check(pose.face === undefined || (typeof pose.face === 'string' && FACE_ID.test(pose.face)), `${where}: Gesicht ist ungültig`);
}

function checkName(name) {
  check(typeof name === 'string' && name.isWellFormed() && !CONTROL_CHARACTER.test(name), 'Name enthält ungültige Zeichen');
  check(name.length > 0 && [...name].length <= MAX_NAME_LENGTH, `Name muss 1 bis ${MAX_NAME_LENGTH} Zeichen haben`);
  check(!name.startsWith(' ') && !name.endsWith(' '), 'Name darf nicht mit einem Leerzeichen beginnen oder enden');
}

// Was JSON.parse durchgehen lässt oder verschluckt, die Firmware aber ablehnt.
function checkNotation(text, motion) {
  const withoutStrings = text.replace(/"(?:[^"\\]|\\.)*"/g, '');
  check(!/[-.]|\d[eE]/.test(withoutStrings), 'Zahlen müssen ohne Vorzeichen, Komma und Exponent geschrieben sein');
  const fieldCount = [motion, ...motion.poses].reduce((sum, object) => sum + Object.keys(object).length, 0);
  check(withoutStrings.split(':').length - 1 === fieldCount, 'Ein Feld kommt doppelt vor');
}

/** Liest eine Bewegungsdatei (Uint8Array). Wirft MotionFormatError, wenn irgendetwas daran nicht stimmt. */
export function parseMotion(bytes) {
  check(bytes.length <= MAX_MOTION_BYTES, `Datei ist größer als ${MAX_MOTION_BYTES / 1024} KB`);
  let text;
  let motion;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    motion = JSON.parse(text);
  } catch {
    throw new MotionFormatError('Datei ist kein gültiges JSON');
  }
  checkFields(motion, ['version', 'name', 'repeat', 'poses'], [], 'Bewegung');
  check(motion.version === 1, 'Version der Datei wird nicht unterstützt');
  checkName(motion.name);
  checkInteger(motion.repeat, 0, MAX_REPEAT, 'Wiederholungen');
  check(Array.isArray(motion.poses) && motion.poses.length >= 1 && motion.poses.length <= MAX_POSES, `Bewegung muss 1 bis ${MAX_POSES} Posen haben`);
  motion.poses.forEach((pose, i) => checkPose(pose, `Pose ${i + 1}`));
  checkNotation(text, motion);
  return motion;
}
