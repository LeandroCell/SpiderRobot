import { SERVO_NAMES } from './robot-client.js';

// Vereinfachte Maße in Millimetern, abgelesen aus den Zeichnungen von Sesame.
const HIP = { right: 23, front: 22 };
export const ARM_LENGTH = 33;
export const LEG_LENGTH = 43;
export const LEG_OFFSET = 8; // Das Bein sitzt seitlich neben dem Arm.
export const BODY_BELOW_KNEE = 14;
const GROUND_TOLERANCE = 3;

const leg = (name, hip, knee, side, end) => ({ name, hip: SERVO_NAMES.indexOf(hip), knee: SERVO_NAMES.indexOf(knee), side, end });

/** Vom Roboter aus gesehen. side: 1 rechts, -1 links. end: 1 vorn, -1 hinten. hip und knee sind Servo-Nummern. */
export const LEGS = [
  leg('Vorn links', 'L1', 'L3', -1, 1),
  leg('Vorn rechts', 'R1', 'R3', 1, 1),
  leg('Hinten links', 'L2', 'L4', -1, -1),
  leg('Hinten rechts', 'R2', 'R4', 1, -1),
];

const sin = (degrees) => Math.sin(degrees * Math.PI / 180);
const cos = (degrees) => Math.cos(degrees * Math.PI / 180);

/**
 * Rechnet acht Servo-Winkel in die Stellung der Beine um, ohne Physik: Der Körper bleibt waagerecht und sinkt,
 * bis ein Fuß oder er selbst den Boden berührt.
 *
 * heading: 0 zur Seite, 90 nach vorn, -90 nach hinten. lift: 0 senkrecht nach unten, 90 waagerecht, 180 nach oben.
 */
export function robotPose(angles) {
  const lifts = LEGS.map(({ knee, side, end }) => (side === end ? 180 - angles[knee] : angles[knee]));
  const kneeHeight = Math.max(BODY_BELOW_KNEE, ...lifts.map((lift) => LEG_LENGTH * cos(lift)));
  const legs = LEGS.map(({ hip: servo, side, end }, i) => {
    const heading = side === 1 ? angles[servo] - 90 : 90 - angles[servo];
    const lift = lifts[i];
    const hip = { right: side * HIP.right, front: end * HIP.front };
    const at = (outward, sideward) => ({
      right: hip.right + side * (outward * cos(heading) - end * sideward * sin(heading)),
      front: hip.front + outward * sin(heading) + end * sideward * cos(heading),
    });
    const up = kneeHeight - LEG_LENGTH * cos(lift);
    return {
      heading,
      lift,
      hip,
      knee: { ...at(ARM_LENGTH, LEG_OFFSET), up: kneeHeight },
      foot: { ...at(ARM_LENGTH + LEG_LENGTH * sin(lift), LEG_OFFSET), up },
      onGround: up < GROUND_TOLERANCE,
    };
  });
  return { kneeHeight, legs };
}
