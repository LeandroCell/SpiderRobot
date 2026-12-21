#include "check.h"
#include "../spider-robot/motion-player.h"
#include <filesystem>
#include <fstream>
#include <iterator>
#include <string>
#include <vector>

static const std::filesystem::path FIXTURES = "../../fixtures";

static Motion readMotion(const std::string& name) {
  std::ifstream file(FIXTURES / "motions/valid" / (name + ".json"), std::ios::binary);
  const std::string json(std::istreambuf_iterator<char>(file), {});
  Motion motion;
  CHECK(parseMotion(json.data(), json.size(), motion));
  return motion;
}

static std::string describe(uint32_t time, const MotionCommand& command) {
  if (command.face) return std::to_string(time) + " face " + command.face;
  return std::to_string(time) + " servo " + std::to_string(command.servo) + " " + std::to_string(command.angle);
}

struct Playback {
  Motion motion;
  MotionPlayer player;
  uint32_t startMs;
  std::vector<std::string> log;
  std::vector<uint32_t> servoTimes;

  Playback(const std::string& name, uint32_t gapMs, uint32_t startMs = 0) : motion(readMotion(name)), startMs(startMs) {
    player.start(motion, startMs, gapMs);
  }
  void poll(uint32_t time) {
    MotionCommand command;
    while (player.next(startMs + time, command)) {
      log.push_back(describe(time, command));
      if (!command.face) servoTimes.push_back(time);
    }
  }
};

static void checkFixture(const std::string& name, uint32_t startMs) {
  std::ifstream file(FIXTURES / "playback" / (name + ".txt"));
  std::vector<std::string> expected;
  for (std::string line; std::getline(file, line);) expected.push_back(line);
  CHECK(expected.size() > 1);
  Playback playback(name, std::stoi(expected[0].substr(4)), startMs);
  expected.erase(expected.begin());

  for (uint32_t time = 0; playback.log.size() < expected.size(); time++) {
    playback.poll(time);
    if (!playback.player.isPlaying()) {
      playback.log.push_back(std::to_string(time) + " end");
      break;
    }
  }
  if (playback.log != expected) {
    std::printf("Anderer Ablauf: %s\n", name.c_str());
    for (const std::string& line : playback.log) std::printf("  %s\n", line.c_str());
  }
  CHECK(playback.log == expected);
}

int main() {
  // Dieselben Abläufe prüft editor/test/playback.test.js.
  for (const auto& entry : std::filesystem::directory_iterator(FIXTURES / "motions/valid")) {
    checkFixture(entry.path().stem().string(), 0);
    checkFixture(entry.path().stem().string(), 0xFFFFFF00);  // millis() läuft nach 49 Tagen über
  }

  {  // Nach dem Stopp kommt nichts mehr, danach lässt sich neu starten
    Playback playback("endless", 20);
    for (uint32_t time = 0; time <= 1000; time++) playback.poll(time);
    const size_t before = playback.log.size();
    playback.player.stop();
    CHECK(!playback.player.isPlaying());
    for (uint32_t time = 1000; time < 3000; time++) playback.poll(time);
    CHECK(playback.log.size() == before);
    playback.player.start(playback.motion, 3000, 20);
    playback.poll(3000);
    CHECK(playback.log.back() == "3000 servo 0 90");
  }
  {  // Nach langer Blockade geht es dort weiter, wo die Bewegung stand, statt Posen zu überspringen
    Playback playback("repeated", 20);
    for (uint32_t time = 0; time <= 400; time++) playback.poll(time);
    for (uint32_t time = 5000; playback.player.isPlaying(); time++) playback.poll(time);
    const std::vector<std::string> rest(playback.log.begin() + 9, playback.log.end());
    const std::vector<std::string> expected = {"5000 servo 0 45", "5020 servo 6 135", "5300 servo 0 90",
                                               "5320 servo 6 90", "5800 servo 0 45", "5820 servo 6 135"};
    CHECK(rest == expected);
  }
  {  // Kleine Verspätungen summieren sich nicht, die Servo-Pause gilt trotzdem immer
    Playback playback("repeated", 20);
    uint32_t end = 0;
    for (uint32_t time = 0; playback.player.isPlaying(); time += 7) playback.poll(end = time);
    CHECK(end >= 1600 && end < 1607);
    for (size_t i = 1; i < playback.servoTimes.size(); i++) CHECK(playback.servoTimes[i] - playback.servoTimes[i - 1] >= 20);
  }
  std::puts("ok motion-player-test");
}
