#pragma once
// Berechnet, welcher Servo-Befehl gerade fällig ist. Wartet nie und kennt keine Hardware.
// Gleicher Ablauf wie in editor/playback.js.

#include "motion-format.h"

struct MotionCommand {
  const char* face;  // gesetzt: Gesicht wechseln, sonst Servo bewegen
  uint8_t servo;
  uint8_t angle;
};

class MotionPlayer {
public:
  // motion muss bis zum Ende oder Stopp unverändert bleiben. gapMs ist die Pause zwischen zwei Servo-Befehlen.
  void start(const Motion& newMotion, uint32_t nowMs, uint32_t newGapMs) {
    motion = &newMotion;
    gapMs = newGapMs;
    poseIndex = 0;
    runsDone = 0;
    poseStartMs = nowMs;
    lastCommandMs = nowMs - gapMs;
    enterPose();
    face = "";
    for (int16_t& angle : angles) angle = -1;
  }

  void stop() { motion = nullptr; }
  bool isPlaying() const { return motion != nullptr; }

  // So lange aufrufen, bis false kommt: Dann ist im Moment nichts mehr fällig.
  bool next(uint32_t nowMs, MotionCommand& command) {
    while (motion) {
      const Pose& pose = motion->poses[poseIndex];
      if (!poseEntered) {
        if (isBefore(nowMs, poseStartMs)) return false;
        skipLostTime(nowMs, poseStartMs);
        poseEntered = true;
        if (pose.face[0] != '\0' && strcmp(pose.face, face) != 0) {
          face = pose.face;
          command = {face, 0, 0};
          return true;
        }
      }

      while (servo < SERVO_COUNT && angles[servo] == pose.angles[servo]) servo++;
      if (servo < SERVO_COUNT) {
        const uint32_t dueMs = poseStartMs + busyMs;
        if (isBefore(nowMs, dueMs) || nowMs - lastCommandMs < gapMs) return false;
        skipLostTime(nowMs, dueMs);
        lastCommandMs = nowMs;
        busyMs += gapMs;
        angles[servo] = pose.angles[servo];
        command = {nullptr, servo, pose.angles[servo]};
        return true;
      }

      const uint32_t endMs = poseStartMs + (busyMs > pose.durationMs ? busyMs : pose.durationMs);
      if (isBefore(nowMs, endMs)) return false;
      poseStartMs = endMs;
      enterPose();
      if (++poseIndex < motion->poseCount) continue;
      poseIndex = 0;
      if (motion->repeat > 0 && ++runsDone == motion->repeat) stop();
    }
    return false;
  }

private:
  const Motion* motion = nullptr;
  const char* face = "";
  int16_t angles[SERVO_COUNT];  // zuletzt befohlen, -1 = noch nicht
  uint32_t gapMs = 0;
  uint32_t poseStartMs = 0;
  uint32_t lastCommandMs = 0;
  uint32_t busyMs = 0;  // so lange beschäftigen die bisherigen Servo-Befehle die Pose
  uint8_t poseIndex = 0;
  uint8_t runsDone = 0;
  uint8_t servo = 0;
  bool poseEntered = false;

  void enterPose() {
    poseEntered = false;
    servo = 0;
    busyMs = 0;
  }

  // Richtig auch dann, wenn die Uhr nach 49 Tagen überläuft.
  static bool isBefore(uint32_t a, uint32_t b) { return static_cast<int32_t>(a - b) < 0; }

  // Kleine Verspätungen holt die Pose wieder auf. Nach einer langen Blockade verschiebt sich der Ablauf,
  // sonst liefen die verpassten Posen im Zeitraffer durch.
  void skipLostTime(uint32_t nowMs, uint32_t dueMs) {
    if (nowMs - dueMs > gapMs) poseStartMs += nowMs - dueMs;
  }
};
