#pragma once
// Führt aus, was der MotionPlayer für eigene Bewegungen gerade verlangt.

#include "servo-control.h"
#include "movement-sequences.h"

void exitIdle();

// Nur aus loop() aufrufen: Dann ist eine vorher laufende Sesame-Bewegung sicher beendet.
// Führt höchstens einen Befehl aus. Ein Gesicht zu zeichnen dauert länger als die kürzeste Pose, in einer
// Schleife wäre also immer schon der nächste fällig, und Webserver und Stopp kämen nie mehr dran.
inline void updatePlayback() {
  MotionCommand command;
  if (!player.next(millis(), command)) return;
  if (!command.face) {
    writeServo(command.servo, command.angle);
  } else if (strcmp(command.face, "idle") == 0) {
    enterIdle();  // mit Blinzeln, wie nach einer Sesame-Bewegung
  } else {
    exitIdle();
    setFaceWithMode(command.face, FACE_ANIM_LOOP);
  }
}
