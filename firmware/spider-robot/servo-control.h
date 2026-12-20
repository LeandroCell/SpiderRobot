#pragma once
// Alle Servo-Befehle der Bewegungen laufen hier durch. Nach stopMotion() kommt keiner mehr an.

#include <Arduino.h>

extern String currentCommand;
extern int motorCurrentDelay;
void writeServo(uint8_t channel, int angle);  // bewegt ein Servo sofort
void serviceRobot();                          // bedient Webserver, DNS und Gesicht einmal
void runStandPose(int face);

inline bool motionStopped = false;

// Die laufende Bewegung endet von selbst: Wartezeiten und Servo-Befehle entfallen ab jetzt.
inline void stopMotion() {
  currentCommand = "";
  motionStopped = true;
}

// Vor jedem neuen Befehl aufrufen, nie während einer laufenden Bewegung.
inline void allowMotion() {
  motionStopped = false;
}

inline void delayWithFace(unsigned long ms) {
  unsigned long start = millis();
  while (!motionStopped && millis() - start < ms) serviceRobot();
}

inline void setServoAngle(uint8_t channel, int angle) {
  if (channel >= 8 || motionStopped) return;
  writeServo(channel, angle);
  delayWithFace(motorCurrentDelay);
}

// Wartet, solange der Befehl derselbe bleibt. Bei einem Wechsel stellt sich der Roboter erst hin.
inline bool pressingCheck(String cmd, int ms) {
  unsigned long start = millis();
  while (millis() - start < (unsigned long)ms) {
    serviceRobot();
    if (motionStopped) return false;
    if (currentCommand != cmd) {
      runStandPose(1);
      return false;
    }
  }
  return !motionStopped;
}
