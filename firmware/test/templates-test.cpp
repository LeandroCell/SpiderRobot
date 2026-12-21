// Zeichnet die 19 Sesame-Bewegungen auf und macht daraus die Vorlagen des Editors.
// Ohne Argument: prüft, ob editor/templates.json dazu passt. Mit --write: schreibt die Datei neu.
#include <fstream>
#include <functional>
#include <iterator>
#include <map>
#include <vector>
#include "Arduino.h"
#include "check.h"
#include "../spider-robot/motion-player.h"
#include "../spider-robot/servo-control.h"
#include "../spider-robot/movement-sequences.h"

static const char* const TEMPLATES_FILE = "../../editor/templates.json";
static const uint32_t GAP_MS = 20;

struct ServoWrite { uint32_t time; uint8_t servo; uint8_t angle; };
struct FaceChange { uint32_t time; std::string face; };
static std::vector<ServoWrite> writes;
static std::vector<FaceChange> faces;
static unsigned long now, stopAt;

int frameDelay = 100, walkCycles = 10, motorCurrentDelay = GAP_MS;
String currentCommand;
unsigned long millis() { return now; }
void setFace(const String& face) { faces.push_back({(uint32_t)now, face}); }
void setFaceMode(FaceAnimMode) {}
void setFaceWithMode(const String& face, FaceAnimMode) { setFace(face); }
void enterIdle() { setFace("idle"); }
void writeServo(uint8_t servo, int angle) {
  CHECK(angle >= 0 && angle <= 180);
  writes.push_back({(uint32_t)now, servo, (uint8_t)angle});
}
void serviceRobot() {
  if (++now == stopAt) stopMotion();
}

struct Source { const char* id; const char* name; std::function<void()> run; bool isEndless = false; };
static const std::vector<Source> sources = {
  {"rest", "Ausruhen", runRestPose},
  {"stand", "Stehen", [] { runStandPose(1); }},
  {"wave", "Winken", runWavePose},
  {"dance", "Tanzen", runDancePose},
  {"swim", "Schwimmen", runSwimPose},
  {"point", "Zeigen", runPointPose},
  {"pushup", "Liegestütze", runPushupPose},
  {"bow", "Verbeugen", runBowPose},
  {"cute", "Niedlich", runCutePose},
  {"freaky", "Verrückt", runFreakyPose},
  {"worm", "Wurm", runWormPose},
  {"shake", "Schütteln", runShakePose},
  {"shrug", "Schulterzucken", runShrugPose},
  {"dead", "Tot", runDeadPose},
  {"crab", "Krabbe", runCrabPose},
  {"forward", "Vorwärts", runWalkPose, true},
  {"backward", "Rückwärts", runWalkBackward, true},
  {"left", "Linksdrehen", runTurnLeft, true},
  {"right", "Rechtsdrehen", runTurnRight, true},
};

// Servo-Befehle, die ohne Pause aufeinander folgen. Daraus wird eine Pose.
struct Step { uint32_t start, end; std::map<int, int> angles; std::string face; };

static std::vector<Step> recordSteps(const Source& source) {
  now = 0;
  stopAt = source.isEndless ? 5000 : -1;
  writes.clear();
  faces.clear();
  currentCommand = source.id;
  allowMotion();
  source.run();

  std::vector<Step> steps;
  uint32_t lastWrite = 0;
  for (const ServoWrite& write : writes) {
    const bool isNewStep = steps.empty() || write.time - lastWrite > GAP_MS || steps.back().angles.count(write.servo);
    if (isNewStep) {
      if (!steps.empty()) steps.back().end = write.time;
      steps.push_back({write.time, 0, {}, ""});
    }
    steps.back().angles[write.servo] = write.angle;
    lastWrite = write.time;
  }
  steps.back().end = now;

  // Mehrere Gesichter innerhalb einer Pose: Das letzte bleibt stehen, also zählt es.
  for (const FaceChange& change : faces) {
    size_t i = 0;
    while (i + 1 < steps.size() && steps[i + 1].start <= change.time) i++;
    steps[i].face = change.face;
  }
  return steps;
}

static std::string toJson(const Source& source, const std::vector<Step>& steps, size_t first, size_t count) {
  std::map<int, int> state;
  for (size_t i = 0; i < first; i++) for (auto [servo, angle] : steps[i].angles) state[servo] = angle;
  std::string json = std::string("{\n  \"version\": 1,\n  \"name\": \"") + source.name + "\",\n  \"repeat\": " +
                     (source.isEndless ? "0" : "1") + ",\n  \"poses\": [";
  for (size_t i = first; i < first + count; i++) {
    for (auto [servo, angle] : steps[i].angles) state[servo] = angle;
    CHECK(state.size() == SERVO_COUNT);
    json += i == first ? "\n    { \"angles\": [" : ",\n    { \"angles\": [";
    for (auto [servo, angle] : state) json += (servo ? ", " : "") + std::to_string(angle);
    json += "], \"durationMs\": " + std::to_string(steps[i].end - steps[i].start);
    // Beim Laufen setzt Sesame das Gesicht nur einmal am Anfang.
    const std::string& face = i == first && source.isEndless ? steps[0].face : steps[i].face;
    if (face != "") json += ", \"face\": \"" + face + "\"";
    json += " }";
  }
  return json + "\n  ]\n}";
}

// Spielt die Vorlage ab und vergleicht mit den aufgezeichneten Befehlen. Innerhalb einer Pose darf die
// Reihenfolge der Servos abweichen, und Befehle, die nichts ändern, entfallen.
static void checkPlayback(const std::string& json, const std::vector<Step>& steps, size_t first, size_t count, bool isEndless) {
  static Motion motion;
  CHECK(parseMotion(json.data(), json.size(), motion));
  MotionPlayer player;
  player.start(motion, 0, GAP_MS);
  const uint32_t runMs = steps[first + count - 1].end - steps[first].start;
  std::vector<ServoWrite> played;
  uint32_t time = 0;
  for (; player.isPlaying() && time < 2 * runMs; time++) {
    MotionCommand command;
    while (player.next(time, command)) if (!command.face) played.push_back({time, command.servo, command.angle});
  }
  CHECK(isEndless ? player.isPlaying() : time == runMs + 1);

  // Bei endlosen Bewegungen den zweiten Durchlauf vergleichen: Der erste stellt zu Beginn alle Servos.
  const uint32_t offset = isEndless ? runMs : 0;
  std::map<int, int> state;
  for (size_t i = 0; i < first; i++) for (auto [servo, angle] : steps[i].angles) state[servo] = angle;
  size_t compared = 0;
  for (size_t i = first; i < first + count; i++) {
    std::map<int, int> expected, actual;
    for (auto [servo, angle] : steps[i].angles) if (!state.count(servo) || state[servo] != angle) expected[servo] = angle;
    for (auto [servo, angle] : steps[i].angles) state[servo] = angle;
    const uint32_t start = steps[i].start - steps[first].start + offset, end = steps[i].end - steps[first].start + offset;
    for (const ServoWrite& write : played) {
      if (write.time < start || write.time >= end) continue;
      CHECK(!actual.count(write.servo));
      actual[write.servo] = write.angle;
      compared++;
    }
    CHECK(actual == expected);
  }
  CHECK(compared > 0);
}

int main(int argc, char** argv) {
  CHECK(sources.size() == 19);
  std::string all = "[";
  for (const Source& source : sources) {
    const std::vector<Step> steps = recordSteps(source);
    // Laufbewegungen: Anlauf und erster Durchlauf legen alle Winkel fest, der zweite wiederholt sich.
    const size_t first = source.isEndless ? 5 : 0;
    const size_t count = source.isEndless ? 4 : steps.size();
    CHECK(steps.size() >= first + count);
    const std::string json = toJson(source, steps, first, count);
    checkPlayback(json, steps, first, count, source.isEndless);
    all += std::string(all == "[" ? "\n" : ",\n") + "{ \"id\": \"" + source.id + "\", \"motion\": " + json + " }";
  }
  all += "\n]\n";

  if (argc > 1 && std::string(argv[1]) == "--write") {
    std::ofstream(TEMPLATES_FILE, std::ios::binary) << all;
    std::puts("editor/templates.json geschrieben");
    return 0;
  }
  std::ifstream file(TEMPLATES_FILE, std::ios::binary);
  const std::string stored(std::istreambuf_iterator<char>(file), {});
  if (stored != all) std::puts("editor/templates.json ist veraltet. Neu erzeugen: npm run templates");
  CHECK(stored == all);
  std::puts("ok templates-test");
}
