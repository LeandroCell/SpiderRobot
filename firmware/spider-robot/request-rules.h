#pragma once
// Regeln für Anfragen, ohne Webserver testbar.

#include <Arduino.h>

// Was nicht ausdrücklich frei ist, braucht eine Anmeldung. Das gilt auch für neue /api-Adressen.
inline bool isPublicRequest(bool isGet, const char* path, bool onlyStop) {
  if (!isGet) return strcmp(path, "/api/stop") == 0 || strcmp(path, "/api/session") == 0;
  if (strcmp(path, "/api/status") == 0) return true;
  if (strcmp(path, "/cmd") == 0) return onlyStop;
  return strncmp(path, "/api/", 5) != 0 && strcmp(path, "/getSettings") != 0 && strcmp(path, "/setSettings") != 0;
}

// Zum Beispiel "app.js.gz". Keine Ordner, keine versteckten Dateien.
inline bool isEditorFileName(const char* name) {
  const size_t length = strlen(name);
  if (length < 4 || length > 40 || strcmp(name + length - 3, ".gz") != 0) return false;
  for (size_t i = 0; i < length; i++) {
    const char c = name[i];
    const bool isWordChar = (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-';
    const bool isSingleDot = c == '.' && i > 0 && name[i - 1] != '.';
    if (!isWordChar && !isSingleDot) return false;
  }
  return true;
}

// Befehle, die loop() in spider-robot.ino kennt.
inline bool isSesameCommand(const char* command) {
  static const char* const COMMANDS[] = {"forward", "backward", "left", "right", "rest", "stand", "wave", "dance", "swim", "point",
                                         "pushup", "bow", "cute", "freaky", "worm", "shake", "shrug", "dead", "crab"};
  for (const char* known : COMMANDS) {
    if (strcmp(command, known) == 0) return true;
  }
  return false;
}

// Kennung einer eigenen Bewegung, zugleich ihr Dateiname.
inline bool isMotionId(const char* id) {
  const size_t length = strlen(id);
  if (length < 1 || length > 32) return false;
  for (const char* c = id; *c; c++) {
    if (!((*c >= 'a' && *c <= 'z') || (*c >= '0' && *c <= '9') || *c == '-')) return false;
  }
  return true;
}

// Längen nach WPA2. Ein leeres Passwort steht für ein offenes Netz.
inline bool isWifiInput(const char* ssid, const char* password) {
  const size_t ssidLength = strlen(ssid);
  const size_t passwordLength = strlen(password);
  return ssidLength >= 1 && ssidLength <= 32 && (passwordLength == 0 || (passwordLength >= 8 && passwordLength <= 63));
}

// So groß darf eine Editor-Datei höchstens sein. Während des Ladens liegen alte und neue Fassung nebeneinander,
// danach nur noch die neue. Erst dann muss der Platz für eigene Bewegungen wieder frei sein.
inline size_t editorFileLimit(size_t freeBytes, size_t replacedBytes, size_t reservedBytes) {
  const size_t freeAfterwards = freeBytes + replacedBytes;
  return std::min(freeBytes, freeAfterwards > reservedBytes ? freeAfterwards - reservedBytes : 0);
}
