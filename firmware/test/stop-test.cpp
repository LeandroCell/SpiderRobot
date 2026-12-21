// Stopp muss jede Sesame-Bewegung sofort beenden, egal wann er kommt.
#include <functional>
#include <vector>
#include "Arduino.h"
#include "check.h"
#include "../spider-robot/servo-control.h"
#include "../spider-robot/movement-sequences.h"
#include "../spider-robot/playback.h"

int frameDelay = 100, walkCycles = 10, motorCurrentDelay = 20;
String currentCommand;
void setFace(const String&) {}
void setFaceMode(FaceAnimMode) {}
void enterIdle() {}
void exitIdle() {}

static unsigned long now, stopAt, switchAt;
static unsigned long faceMs = 0;  // so lange überträgt das Display ein Bild
void setFaceWithMode(const String&, FaceAnimMode) { now += faceMs; }
static std::vector<unsigned long> writes;
static uint32_t fingerprint;  // über Servo, Winkel und Zeitpunkt aller Befehle
static size_t writesAtStop;
unsigned long millis() { return now; }
void writeServo(uint8_t channel, int angle) {
  writes.push_back(now);
  for (uint32_t value : {(uint32_t)channel, (uint32_t)angle, (uint32_t)now}) fingerprint = (fingerprint ^ value) * 16777619u;
}
void serviceRobot() {
  now += 5;
  if (now >= stopAt) { stopAt = -1; stopMotion(); writesAtStop = writes.size(); }
  if (now >= switchAt) { switchAt = -1; currentCommand = "wave"; }
}

// Die Prüfzahlen stammen aus der unveränderten Sesame-Fassung. Weicht eine ab, bewegt sich der Roboter anders.
struct SesameMotion { const char* command; std::function<void()> run; uint32_t fingerprint; bool isEndless = false; };
static const std::vector<SesameMotion> motions = {
  {"rest", runRestPose, 0x1f047e55},
  {"stand", [] { runStandPose(1); }, 0xc9d66c05},
  {"wave", runWavePose, 0x2acc9d34},
  {"dance", runDancePose, 0x01f06301},
  {"swim", runSwimPose, 0x26ab65c5},
  {"point", runPointPose, 0xcbfd3538},
  {"pushup", runPushupPose, 0x4079f536},
  {"bow", runBowPose, 0x8911a17a},
  {"cute", runCutePose, 0x1a668b3b},
  {"freaky", runFreakyPose, 0x8a85e4a3},
  {"worm", runWormPose, 0x2543e609},
  {"shake", runShakePose, 0x3979cb56},
  {"shrug", runShrugPose, 0x843a38cd},
  {"dead", runDeadPose, 0x24c44a67},
  {"crab", runCrabPose, 0x96bed411},
  {"forward", runWalkPose, 0xda645d07, true},
  {"backward", runWalkBackward, 0x801f58f7, true},
  {"left", runTurnLeft, 0x5743c049, true},
  {"right", runTurnRight, 0x67cb737b, true},
};

static void play(const SesameMotion& motion, unsigned long stopTime, unsigned long switchTime = -1) {
  now = 0; stopAt = stopTime; switchAt = switchTime;
  writes.clear();
  fingerprint = 2166136261u;
  currentCommand = motion.command;
  allowMotion();
  motion.run();
}

int main() {
  CHECK(motions.size() == 19);
  for (const SesameMotion& motion : motions) {
    play(motion, -1, motion.isEndless ? 5000 : -1);
    CHECK(fingerprint == motion.fingerprint);
    for (unsigned long stopTime = 5; stopTime < 12000; stopTime += 35) {
      play(motion, stopTime);
      const bool stoppedInTime = now >= stopTime;
      CHECK(!writes.empty() || stopTime <= 100);
      if (!stoppedInTime) break;  // Bewegung war schon vorher zu Ende
      CHECK(writes.size() == writesAtStop);
      CHECK(now < stopTime + 10);
      CHECK(currentCommand == "");
    }
  }

  // Richtungswechsel ohne Stopp: Sesame stellt sich erst hin, der neue Befehl bleibt erhalten.
  play({"forward", runWalkPose, true}, -1, 1000);
  CHECK(currentCommand == "wave");
  CHECK(writes.back() > 1000);

  // Nach einem Stopp lässt sich wieder starten.
  play({"wave", runWavePose, 0}, 300);
  const size_t stoppedWrites = writes.size();
  play({"wave", runWavePose, 0}, -1);
  CHECK(writes.size() > stoppedWrites);

  // Eigene Bewegung und Sesame-Bewegung lösen einander ab, nie laufen beide.
  static Motion own = {};
  own.poseCount = 1;
  own.poses[0].durationMs = 1000;
  play({"wave", runWavePose, 0}, 300);
  startOwnMotion(own, now);
  CHECK(player.isPlaying());
  CHECK(motionStopped);  // eine noch laufende Sesame-Bewegung bewegt kein Servo mehr
  stopMotion();
  CHECK(!player.isPlaying());
  currentCommand = "wave";
  startOwnMotion(own, now);
  CHECK(currentCommand == "");
  allowMotion();
  CHECK(!player.isPlaying());
  CHECK(!motionStopped);

  // Das Display braucht länger als eine Pose dauert. Trotzdem muss der Webserver drankommen, sonst wirkt Stopp nicht.
  static Motion faces = {};
  faces.poseCount = 2;
  strcpy(faces.poses[0].face, "happy");
  strcpy(faces.poses[1].face, "sad");
  faces.poses[0].durationMs = faces.poses[1].durationMs = 20;
  now = 0; stopAt = 1000; switchAt = -1; faceMs = 24;
  startOwnMotion(faces, now);
  while (player.isPlaying() && now < 5000) {
    serviceRobot();
    updatePlayback();
  }
  CHECK(!player.isPlaying());
  CHECK(now < 1100);

  std::puts("ok stop-test");
}
