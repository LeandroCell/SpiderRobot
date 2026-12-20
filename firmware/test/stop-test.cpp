// Stopp muss jede Sesame-Bewegung sofort beenden, egal wann er kommt.
#include <functional>
#include <vector>
#include "Arduino.h"
#include "check.h"
#include "../spider-robot/servo-control.h"
#include "../spider-robot/movement-sequences.h"

int frameDelay = 100, walkCycles = 10, motorCurrentDelay = 20;
String currentCommand;
void setFace(const String&) {}
void setFaceMode(FaceAnimMode) {}
void setFaceWithMode(const String&, FaceAnimMode) {}
void enterIdle() {}

static unsigned long now, stopAt, switchAt;
static std::vector<unsigned long> writes;
static size_t writesAtStop;
unsigned long millis() { return now; }
void writeServo(uint8_t, int) { writes.push_back(now); }
void serviceRobot() {
  now += 5;
  if (now >= stopAt) { stopAt = -1; stopMotion(); writesAtStop = writes.size(); }
  if (now >= switchAt) { switchAt = -1; currentCommand = "wave"; }
}

struct Motion { const char* command; std::function<void()> run; };
static const std::vector<Motion> motions = {
  {"rest", runRestPose}, {"stand", [] { runStandPose(1); }}, {"wave", runWavePose}, {"dance", runDancePose},
  {"swim", runSwimPose}, {"point", runPointPose}, {"pushup", runPushupPose}, {"bow", runBowPose},
  {"cute", runCutePose}, {"freaky", runFreakyPose}, {"worm", runWormPose}, {"shake", runShakePose},
  {"shrug", runShrugPose}, {"dead", runDeadPose}, {"crab", runCrabPose}, {"forward", runWalkPose},
  {"backward", runWalkBackward}, {"left", runTurnLeft}, {"right", runTurnRight},
};

static void play(const Motion& motion, unsigned long stopTime, unsigned long switchTime = -1) {
  now = 0; stopAt = stopTime; switchAt = switchTime;
  writes.clear();
  currentCommand = motion.command;
  allowMotion();
  motion.run();
}

int main() {
  CHECK(motions.size() == 19);
  for (const Motion& motion : motions) {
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
  play({"forward", runWalkPose}, -1, 1000);
  CHECK(currentCommand == "wave");
  CHECK(writes.back() > 1000);

  // Nach einem Stopp lässt sich wieder starten.
  play({"wave", runWavePose}, 300);
  const size_t stoppedWrites = writes.size();
  play({"wave", runWavePose}, -1);
  CHECK(writes.size() > stoppedWrites);

  std::puts("ok stop-test");
}
