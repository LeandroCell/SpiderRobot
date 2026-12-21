/**
 * Ablauf einer Bewegung als Folge von Ereignissen, gleiche Regeln wie firmware/spider-robot/motion-player.h.
 * gapMs ist die Pause zwischen zwei Servo-Befehlen. Endlose Bewegungen liefern endlos viele Ereignisse.
 *
 * Die erste Pose stellt alle Servos, jede weitere nur die, deren Winkel sich ändert.
 */
export function* motionCommands(motion, gapMs) {
  const angles = [];
  let face;
  let poseStartMs = 0;
  for (let run = 0; motion.repeat === 0 || run < motion.repeat; run++) {
    for (const [index, pose] of motion.poses.entries()) {
      yield { timeMs: poseStartMs, type: 'pose', index };
      if (pose.face && pose.face !== face) {
        face = pose.face;
        yield { timeMs: poseStartMs, type: 'face', face };
      }
      let busyMs = 0;
      for (const [servo, angle] of pose.angles.entries()) {
        if (angles[servo] === angle) continue;
        angles[servo] = angle;
        yield { timeMs: poseStartMs + busyMs, type: 'servo', servo, angle };
        busyMs += gapMs;
      }
      poseStartMs += Math.max(pose.durationMs, busyMs);
    }
  }
  yield { timeMs: poseStartMs, type: 'end' };
}
