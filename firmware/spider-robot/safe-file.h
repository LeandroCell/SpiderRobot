#pragma once
// Speichert erst in eine Zwischendatei und benennt sie dann um. Fällt der Strom aus oder ist der Speicher
// voll, bleibt die alte Datei erhalten. Das Umbenennen geschieht in LittleFS ganz oder gar nicht.

#include <cstddef>
#include <cstdint>

template <typename FileSystem>
bool saveFile(FileSystem& fs, const char* path, const char* temporaryPath, const uint8_t* data, size_t length) {
  auto file = fs.open(temporaryPath, "w", true);
  if (!file) return false;
  bool isWhole = file.write(data, length) == length;
  file.close();
  if (isWhole) {
    // close() meldet keine Fehler, deshalb zählt nur, was wirklich auf dem Speicher liegt.
    auto written = fs.open(temporaryPath, "r");
    isWhole = written && written.size() == length;
    if (written) written.close();
  }
  if (isWhole && fs.rename(temporaryPath, path)) return true;
  fs.remove(temporaryPath);
  return false;
}
