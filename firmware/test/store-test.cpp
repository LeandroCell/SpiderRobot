// Ein Stromausfall an jeder Stelle des Speicherns muss die alte oder die neue Datei übrig lassen.
#include "check.h"
#include "../spider-robot/safe-file.h"
#include <map>
#include <string>

struct PowerLoss {};

// Verhält sich wie LittleFS: Geschriebenes gilt erst nach close(), Umbenennen geschieht ganz oder gar nicht.
struct FakeFileSystem {
  std::map<std::string, std::string> files;
  int stepsUntilPowerLoss = -1;
  size_t freeBytes = 1000;
  bool isWriteBuffered = false;  // wie auf dem Chip: Erst close() merkt, dass der Platz fehlt, und meldet es nicht

  void step() {
    if (stepsUntilPowerLoss == 0) throw PowerLoss();
    stepsUntilPowerLoss--;
  }

  struct File {
    FakeFileSystem* fs = nullptr;
    std::string path, content;
    explicit operator bool() const { return fs != nullptr; }
    size_t write(const uint8_t* data, size_t length) {
      fs->step();
      const size_t written = fs->isWriteBuffered ? length : std::min(length, fs->freeBytes);
      content.append(reinterpret_cast<const char*>(data), written);
      return written;
    }
    size_t size() const { return content.size(); }
    void close() {
      fs->step();
      fs->files[path] = content.substr(0, fs->freeBytes);
      fs = nullptr;
    }
  };

  File open(const char* path, const char* mode = "r", bool = false) {
    step();
    if (mode[0] == 'r') return files.count(path) ? File{this, path, files[path]} : File{};
    files[path] = "";
    return File{this, path, ""};
  }
  bool rename(const char* from, const char* to) {
    step();
    files[to] = files[from];
    files.erase(from);
    return true;
  }
  bool remove(const char* path) {
    step();
    return files.erase(path) > 0;
  }
};

static bool save(FakeFileSystem& fs, const std::string& content) {
  return saveFile(fs, "/motions/a.json", "/motions/.upload", reinterpret_cast<const uint8_t*>(content.data()), content.size());
}

int main() {
  int lostAt = 0;
  for (bool finished = false; !finished; lostAt++) {
    FakeFileSystem fs;
    fs.files["/motions/a.json"] = "old";
    fs.stepsUntilPowerLoss = lostAt;
    try {
      CHECK(save(fs, "new content"));
      finished = true;
    } catch (PowerLoss) {
    }
    const std::string content = fs.files["/motions/a.json"];
    CHECK(content == (finished ? "new content" : "old") || content == "new content");

    fs.stepsUntilPowerLoss = -1;  // nach dem Neustart gelingt ein neuer Versuch
    CHECK(save(fs, "third"));
    CHECK(fs.files["/motions/a.json"] == "third");
    CHECK(fs.files.size() == 1);
  }
  CHECK(lostAt > 3);

  for (bool isWriteBuffered : {false, true}) {
    FakeFileSystem full;
    full.files["/motions/a.json"] = "old";
    full.freeBytes = 5;
    full.isWriteBuffered = isWriteBuffered;
    CHECK(!save(full, "new content"));
    CHECK(full.files["/motions/a.json"] == "old");
    CHECK(full.files.size() == 1);
  }

  std::puts("ok store-test");
}
