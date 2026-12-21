#include "check.h"
#include "../spider-robot/motion-format.h"
#include <filesystem>
#include <fstream>
#include <iterator>
#include <string>

static const std::filesystem::path FIXTURES = "../../fixtures/motions";

static std::string readFile(const std::filesystem::path& path) {
  std::ifstream file(path, std::ios::binary);
  CHECK(file.good());
  return std::string(std::istreambuf_iterator<char>(file), {});
}

static bool parse(const std::string& json, Motion& motion) {
  return parseMotion(json.data(), json.size(), motion);
}

// Dieselben Dateien prüft editor/test/motion.test.js.
static int countWrongAnswers(const char* folder, bool expected) {
  int files = 0, wrong = 0;
  for (const auto& entry : std::filesystem::directory_iterator(FIXTURES / folder)) {
    Motion motion;
    files++;
    if (parse(readFile(entry.path()), motion) == expected && (motion.poseCount > 0) == expected) continue;
    wrong++;
    std::printf("Falsch beurteilt: %s\n", entry.path().c_str());
  }
  CHECK(files > 0);
  return wrong;
}

int main() {
  const int wrong = countWrongAnswers("valid", true) + countWrongAnswers("invalid", false);
  CHECK(wrong == 0);

  Motion motion;
  const std::string wave = readFile(FIXTURES / "valid/wave.json");
  CHECK(parse(wave, motion));
  CHECK(std::string(motion.name) == "Winken");
  CHECK(motion.repeat == 3);
  CHECK(motion.poseCount == 2);
  const uint8_t first[] = {135, 45, 45, 135, 0, 180, 0, 180};
  const uint8_t second[] = {135, 45, 45, 135, 0, 180, 90, 100};
  CHECK(std::equal(first, first + 8, motion.poses[0].angles));
  CHECK(std::equal(second, second + 8, motion.poses[1].angles));
  CHECK(motion.poses[0].durationMs == 300);
  CHECK(motion.poses[1].durationMs == 250);
  CHECK(std::string(motion.poses[0].face) == "happy");
  CHECK(std::string(motion.poses[1].face) == "");

  // Eine abgeschnittene Datei hinterlässt keine halbe Bewegung
  for (size_t length = 0; length < wave.rfind('}') + 1; length++) {
    const std::string start(wave, 0, length);
    CHECK(!parse(start, motion));
    CHECK(motion.poseCount == 0);
  }

  CHECK(parse(readFile(FIXTURES / "valid/escaped-text.json"), motion));
  CHECK(std::string(motion.name) == "\"\\/ ä€🕷");
  CHECK(std::string(motion.poses[0].face) == "happy");

  CHECK(parse(readFile(FIXTURES / "valid/largest-values.json"), motion));
  CHECK(motion.poseCount == MAX_POSES);
  CHECK(motion.poses[MAX_POSES - 1].durationMs == 10000);
  CHECK(motion.poses[MAX_POSES - 1].angles[7] == 180);

  std::puts("ok motion-format-test");
}
