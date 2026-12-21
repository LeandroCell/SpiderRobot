#pragma once
// HTTP-Schnittstelle von SpiderRobot: Anmeldung, Stopp, WLAN und Updates.
// Wird mitten in spider-robot.ino eingebunden und nutzt dessen globale Variablen.

#include <ArduinoJson.h>
#include <LittleFS.h>
#include <SHA2Builder.h>
#include <Update.h>
#include <esp_app_desc.h>
#include <esp_random.h>
#include <esp_timer.h>
#include <uri/UriBraces.h>
#include <uri/UriGlob.h>
#include <algorithm>
#include <memory>
#include <vector>
#include "motion-format.h"
#include "request-rules.h"
#include "safe-file.h"
#include "session-auth.h"

static const int MAX_BODY_BYTES = 16 * 1024;
static const size_t RESERVED_FOR_USER_DATA = 512 * 1024;
static const size_t MAX_STORED_MOTIONS = 32;
static_assert(MAX_BODY_BYTES >= MAX_MOTION_BYTES, "largest motion file must fit into a request");

SessionAuth auth(ROBOT_PASSWORD, esp_random);
String requestBody;
bool uploadComplete = false;
File editorUpload;
bool restartRequested = false;
unsigned long restartRequestedMs = 0;

// ---------- Antworten ----------

String errorJson(const char* code, const char* message) {
  return String("{\"error\":{\"code\":\"") + code + "\",\"message\":\"" + message + "\"}}";
}

void sendError(int status, const char* code, const char* message) {
  server.send(status, "application/json", errorJson(code, message));
}

void sendOk() {
  server.send(200, "application/json", "{\"ok\":true}");
}

// ---------- Zugang ----------

uint64_t nowMs() {
  return esp_timer_get_time() / 1000;
}

bool isAllowed() {
  const bool onlyStop = server.args() == 1 && server.hasArg("stop");
  return isPublicRequest(server.method() == HTTP_GET, server.uri().c_str(), onlyStop) ||
         auth.isValid(server.header("Authorization").c_str(), nowMs());
}

// Der Webserver liest den Inhalt einer Anfrage, bevor er den Handler aufruft. Deshalb wird schon beim
// ersten Block abgelehnt. Formulare (multipart) kommen hier nicht vorbei, sie begrenzt nur RequestBudget.
void refuseBody(int status, const char* code, const char* message) {
  const String json = errorJson(code, message);
  NetworkClient& client = server.client();
  client.printf("HTTP/1.1 %d Error\r\nContent-Type: application/json\r\nContent-Length: %u\r\nConnection: close\r\n\r\n%s",
                status, (unsigned)json.length(), json.c_str());
  // Ungelesene Daten würden die Verbindung abbrechen, bevor die Antwort ankommt.
  uint8_t ignored[256];
  const unsigned long start = millis();
  while (client.connected() && millis() - start < 100) {
    if (client.available()) client.read(ignored, sizeof(ignored));
    else delay(1);
  }
  client.stop();
}

bool acceptBody(int maxBytes) {
  const int length = server.clientContentLength();
  if (!isAllowed()) refuseBody(401, "UNAUTHORIZED", "Anmeldung nötig");
  else if (length < 0 || length > maxBytes) refuseBody(413, "TOO_LARGE", "Anfrage ist zu groß");
  else return true;
  return false;
}

void collectBody() {
  HTTPRaw& raw = server.raw();
  if (raw.status == RAW_START) {
    requestBody = "";
    acceptBody(MAX_BODY_BYTES);
  } else if (raw.status == RAW_WRITE) {
    // Ohne diese Prüfung fehlte bei knappem Speicher ein Stück aus der Mitte.
    if (!requestBody.concat(raw.buf, raw.currentSize)) refuseBody(503, "OUT_OF_MEMORY", "Zu wenig Arbeitsspeicher");
  } else if (raw.status == RAW_ABORTED) {
    requestBody = "";  // könnte ein Passwort enthalten
  }
}

void onBody(const Uri& uri, HTTPMethod method, void (*handler)()) {
  server.on(uri, method, [handler]() {
    handler();
    requestBody = "";
  }, collectBody);
}

// ---------- Anmeldung ----------

Preferences sessionStore;

// Ein gemeinsamer Eintrag: So passen Anmeldungen und Passwort auch nach einem Schreibfehler zusammen.
struct StoredSessions {
  char passwordHash[65];
  SavedSessions sessions;
};

String passwordHash() {
  SHA256Builder hash;
  hash.begin();
  hash.add(ROBOT_PASSWORD);
  hash.calculate();
  return hash.toString();
}

// Anmeldungen gelten nach einem Neustart weiter, aber nicht nach einem Wechsel des Passworts.
void restoreSessions() {
  sessionStore.begin("sessions");
  StoredSessions stored;
  if (sessionStore.getBytes("logins", &stored, sizeof(stored)) != sizeof(stored)) return;
  stored.passwordHash[64] = '\0';
  if (passwordHash() == stored.passwordHash) auth.restore(stored.sessions, nowMs());
  else sessionStore.clear();  // sonst gälten sie wieder, wenn das alte Passwort zurückkommt
}

bool saveSessions() {
  StoredSessions stored = {};
  strlcpy(stored.passwordHash, passwordHash().c_str(), sizeof(stored.passwordHash));
  stored.sessions = auth.save(nowMs());
  return sessionStore.putBytes("logins", &stored, sizeof(stored)) == sizeof(stored);
}

void handleLogout() {
  const bool wasLoggedIn = auth.logout(server.header("Authorization").c_str(), nowMs());
  if (!wasLoggedIn || saveSessions()) sendOk();
  else sendError(500, "STORAGE_ERROR", "Abgemeldet, aber nur bis zum nächsten Neustart des Roboters");
}

void handleLogin() {
  JsonDocument request;
  if (deserializeJson(request, requestBody) || !request["password"].is<const char*>()) {
    sendError(400, "INVALID_JSON", "Passwort fehlt");
    return;
  }
  char token[SessionAuth::TOKEN_LENGTH + 1];
  switch (auth.login(request["password"], nowMs(), token)) {
    case LoginResult::Ok:
      saveSessions();
      server.send(200, "application/json",
                  String("{\"token\":\"") + token + "\",\"expiresInSeconds\":" + SessionAuth::SESSION_SECONDS + "}");
      return;
    case LoginResult::WrongPassword: sendError(401, "WRONG_PASSWORD", "Passwort ist falsch"); return;
    case LoginResult::Locked: sendError(429, "LOCKED", "Zu viele Versuche, bitte 30 Sekunden warten"); return;
  }
}

// ---------- Bewegung ----------

void handleStop() {
  stopMotion();
  recordInput();
  sendOk();
}

// {"command":"wave"}, {"face":"happy"} oder beides
void handleApiCommand() {
  JsonDocument request;
  const bool isJson = !deserializeJson(request, requestBody);
  const bool hasCommand = request["command"].is<const char*>();
  const bool hasFace = request["face"].is<const char*>();
  if (!isJson || (!hasCommand && !hasFace)) {
    sendError(400, "INVALID_JSON", "command oder face fehlt");
    return;
  }
  if (hasFace) setFace(request["face"].as<String>());
  if (hasCommand) {
    const String command = request["command"].as<String>();
    if (command == "stop") {
      stopMotion();
    } else {
      player.stop();
      currentCommand = command;
      exitIdle();
    }
  }
  recordInput();
  sendOk();
}

// ---------- Dateispeicher ----------

bool storageReady = false;

// LittleFS beginnt mit zwei Verwaltungsblöcken. Sind sie leer, wurde der Speicher noch nie benutzt.
bool isStorageBlank() {
  const esp_partition_t* partition = esp_partition_find_first(ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_ANY, "spiffs");
  uint8_t bytes[256];
  for (size_t offset = 0; offset < 2 * 4096; offset += sizeof(bytes)) {
    if (!partition || esp_partition_read(partition, offset, bytes, sizeof(bytes)) != ESP_OK) return false;
    for (const uint8_t byte : bytes) if (byte != 0xFF) return false;
  }
  return true;
}

// Formatiert nur einen unbenutzten Speicher von selbst. Sonst gingen eigene Bewegungen unbemerkt verloren.
void mountStorage() {
  storageReady = LittleFS.begin(false) || (isStorageBlank() && LittleFS.begin(true));
  if (!storageReady) Serial.println("Storage is unreadable, not formatting it.");
}

bool isStorageReady() {
  if (!storageReady) sendError(503, "STORAGE_UNREADABLE", "Der Dateispeicher ist nicht lesbar");
  return storageReady;
}

void handleFormatStorage() {
  if (storageReady) {
    sendError(409, "STORAGE_READY", "Der Dateispeicher ist in Ordnung");
    return;
  }
  storageReady = LittleFS.begin(true);
  if (storageReady) sendOk();
  else sendError(500, "STORAGE_ERROR", "Der Dateispeicher ließ sich nicht formatieren");
}

// ---------- Eigene Bewegungen ----------

struct StoredMotion {
  String id;
  String name;  // leer = Datei ist beschädigt
};

// Beim Start gelesen: Alle Dateien zu öffnen dauert zu lange, solange jemand auf Stopp drücken könnte.
std::vector<StoredMotion> storedMotions;
Motion checkedMotion;  // für Prüfungen, zu groß für den Stack
Motion playedMotion;
String playedMotionId;

String motionPath(const String& id) {
  return "/motions/" + id + ".json";
}

bool loadMotion(const String& path, Motion& motion) {
  File file = LittleFS.open(path);
  const size_t length = file.size();
  if (!file || length > MAX_MOTION_BYTES) return false;
  std::unique_ptr<char[]> json(new (std::nothrow) char[length]);
  return json && file.readBytes(json.get(), length) == length && parseMotion(json.get(), length, motion);
}

void readStoredMotions() {
  if (!LittleFS.exists("/motions")) return;
  File folder = LittleFS.open("/motions");
  for (String path = folder.getNextFileName(); path != ""; path = folder.getNextFileName()) {
    if (!path.endsWith(".json")) continue;
    const String id = path.substring(path.lastIndexOf('/') + 1, path.length() - 5);
    // Eine beschädigte Datei bleibt in der Liste, damit man sie löschen kann.
    storedMotions.push_back({id, loadMotion(path, checkedMotion) ? checkedMotion.name : ""});
  }
}

std::vector<StoredMotion>::iterator findStoredMotion(const String& id) {
  return std::find_if(storedMotions.begin(), storedMotions.end(), [&](const StoredMotion& motion) { return motion.id == id; });
}

// Nicht pathArg(): Bei der Adresse "/api/motions/{}" lieferte es die Kennung der vorigen Anfrage.
String lastPathPart() {
  return server.uri().substring(server.uri().lastIndexOf('/') + 1);
}

bool hasMotionId() {
  if (!isStorageReady()) return false;
  if (isMotionId(lastPathPart().c_str())) return true;
  sendError(422, "VALIDATION_ERROR", "Kennung der Bewegung ist ungültig");
  return false;
}

void handleListMotions() {
  if (!isStorageReady()) return;
  String json;
  for (const StoredMotion& motion : storedMotions) {
    if (json != "") json += ",";
    json += "{\"id\":\"" + motion.id + "\",\"name\":" + (motion.name == "" ? "null" : "\"" + jsonEscape(motion.name) + "\"") + "}";
  }
  server.send(200, "application/json", "{\"motions\":[" + json + "]}");
}

void handleGetMotion() {
  if (!hasMotionId()) return;
  const String id = lastPathPart();
  if (findStoredMotion(id) == storedMotions.end()) {
    sendError(404, "NOT_FOUND", "Bewegung nicht gefunden");
    return;
  }
  File file = LittleFS.open(motionPath(id));
  if (file) server.streamFile(file, "application/json");
  else sendError(500, "STORAGE_ERROR", "Bewegung konnte nicht gelesen werden");
}

void handlePutMotion() {
  if (!hasMotionId()) return;
  if (!parseMotion(requestBody.c_str(), requestBody.length(), checkedMotion)) {
    sendError(422, "VALIDATION_ERROR", "Bewegung ist ungültig");
    return;
  }
  const String id = lastPathPart();
  const auto stored = findStoredMotion(id);
  if (stored == storedMotions.end() && storedMotions.size() >= MAX_STORED_MOTIONS) {
    sendError(409, "LIMIT_REACHED", "Es sind schon 32 Bewegungen gespeichert");
    return;
  }
  const uint8_t* content = reinterpret_cast<const uint8_t*>(requestBody.c_str());
  if (!saveFile(LittleFS, motionPath(id).c_str(), "/motions/.upload", content, requestBody.length())) {
    sendError(500, "STORAGE_ERROR", "Bewegung konnte nicht gespeichert werden");
    return;
  }
  if (stored == storedMotions.end()) storedMotions.push_back({id, checkedMotion.name});
  else stored->name = checkedMotion.name;
  sendOk();
}

void handleDeleteMotion() {
  if (!hasMotionId()) return;
  const auto stored = findStoredMotion(lastPathPart());
  if (stored != storedMotions.end()) {
    if (!LittleFS.remove(motionPath(stored->id))) {
      sendError(500, "STORAGE_ERROR", "Bewegung konnte nicht gelöscht werden");
      return;
    }
    storedMotions.erase(stored);
  }
  sendOk();
}

// {"motion":"winken"} für eine eigene oder {"command":"wave"} für eine Sesame-Bewegung
void handlePlayback() {
  JsonDocument request;
  const bool isJson = !deserializeJson(request, requestBody);
  const char* motion = request["motion"].as<const char*>();
  const char* command = request["command"].as<const char*>();
  const bool isValid = isJson && (motion ? !command && isMotionId(motion) : command && isSesameCommand(command));
  if (!isValid) {
    sendError(422, "VALIDATION_ERROR", "Unbekannte Bewegung");
    return;
  }
  if (motion && findStoredMotion(motion) == storedMotions.end()) {
    sendError(404, "NOT_FOUND", "Bewegung nicht gefunden");
    return;
  }
  player.stop();  // playedMotion wird gleich überschrieben
  if (command) {
    // Kein stopMotion(): Eine auslaufende Sesame-Bewegung würde denselben Befehl gleich wieder löschen.
    currentCommand = command;
  } else if (loadMotion(motionPath(motion), playedMotion)) {
    playedMotionId = motion;
    startOwnMotion(playedMotion, millis());
  } else {
    sendError(500, "STORAGE_ERROR", "Bewegung ist beschädigt");
    return;
  }
  exitIdle();
  recordInput();
  sendOk();
}

// Nur aus loop() aufrufen: Dann ist eine vorher laufende Sesame-Bewegung sicher beendet.
void updatePlayback() {
  MotionCommand command;
  while (player.next(millis(), command)) {
    if (!command.face) {
      writeServo(command.servo, command.angle);
    } else if (strcmp(command.face, "idle") == 0) {
      enterIdle();  // mit Blinzeln, wie nach einer Sesame-Bewegung
    } else {
      exitIdle();
      setFaceWithMode(command.face, FACE_ANIM_LOOP);
    }
  }
}

// ---------- Heimnetz ----------

void handleWifiConnect() {
  JsonDocument request;
  if (deserializeJson(request, requestBody) || !request["ssid"].is<const char*>() ||
      !request["password"].is<const char*>() || !isWifiInput(request["ssid"], request["password"])) {
    sendError(422, "VALIDATION_ERROR", "Name oder Passwort des WLANs ist ungültig");
    return;
  }
  if (wifiSetupState != WIFI_SETUP_IDLE) {
    sendError(409, "BUSY", "Es läuft schon ein Verbindungsversuch");
    return;
  }
  queueWifiSetup(request["ssid"].as<String>(), request["password"].as<String>(), true);
  server.send(202, "application/json", "{\"ok\":true}");
}

void handleWifiForget() {
  preferences.remove("ssid");
  preferences.remove("password");
  sendOk();
}

// ---------- Firmware-Update ----------

String firmwareBuildId() {
  const uint8_t* hash = esp_app_get_description()->app_elf_sha256;
  char id[17];
  for (int i = 0; i < 8; i++) snprintf(id + i * 2, 3, "%02x", hash[i]);
  return id;
}

void receiveFirmware() {
  HTTPRaw& raw = server.raw();
  if (raw.status == RAW_START) {
    uploadComplete = false;
    const esp_partition_t* target = esp_ota_get_next_update_partition(nullptr);
    if (!acceptBody(target->size)) return;
    // Das Update überschreibt die vorige Firmware. Vorher muss die laufende als gut gelten, und das tut
    // sie: Gerade kam eine angemeldete Anfrage über das WLAN an.
    confirmFirmware();
    server.allowUpload(server.clientContentLength());
    stopMotion();
    Update.abort();
    if (!Update.begin(server.clientContentLength()) || !Update.setSHA256(server.header("X-Firmware-SHA256").c_str())) {
      Update.abort();
      refuseBody(422, "VALIDATION_ERROR", "Größe oder Prüfsumme der Firmware ist ungültig");
    }
  } else if (raw.status == RAW_WRITE) {
    if (Update.isRunning() && Update.write(raw.buf, raw.currentSize) != raw.currentSize) Update.abort();
  } else if (raw.status == RAW_END) {
    uploadComplete = Update.isRunning() && Update.end();
  } else {
    Update.abort();
  }
}

void handleFirmware() {
  if (!uploadComplete) {
    Update.abort();
    sendError(422, "INVALID_FIRMWARE", "Firmware ist beschädigt, die alte läuft weiter");
    return;
  }
  uploadComplete = false;
  restartRequestedMs = millis();
  restartRequested = true;
  sendOk();
}

// ---------- Editor-Dateien ----------

// Was eigene Bewegungen schon belegen, muss nicht noch einmal frei gehalten werden.
size_t countUserBytes() {
  size_t bytes = 0;
  for (const StoredMotion& motion : storedMotions) bytes += LittleFS.open(motionPath(motion.id)).size();
  return bytes;
}

void receiveEditorFile() {
  HTTPRaw& raw = server.raw();
  static const char* temporaryPath = "/www/.upload";
  if (raw.status == RAW_START) {
    uploadComplete = false;
    if (isAllowed() && !storageReady) {
      refuseBody(503, "STORAGE_UNREADABLE", "Der Dateispeicher ist nicht lesbar");
      return;
    }
    const size_t freeBytes = LittleFS.totalBytes() - LittleFS.usedBytes();
    const size_t userBytes = countUserBytes();
    const size_t reserved = userBytes < RESERVED_FOR_USER_DATA ? RESERVED_FOR_USER_DATA - userBytes : 0;
    const int available = freeBytes > reserved ? freeBytes - reserved : 0;
    if (!acceptBody(available)) return;
    if (!isEditorFileName(lastPathPart().c_str())) {
      refuseBody(422, "VALIDATION_ERROR", "Dateiname ist ungültig");
      return;
    }
    server.allowUpload(server.clientContentLength());
    editorUpload = LittleFS.open(temporaryPath, "w", true);
  } else if (raw.status == RAW_WRITE) {
    if (editorUpload && editorUpload.write(raw.buf, raw.currentSize) != raw.currentSize) editorUpload.close();
  } else if (raw.status == RAW_END) {
    if (!editorUpload) return;
    editorUpload.flush();  // size() sieht sonst nur, was schon auf dem Speicher ist
    const bool isWhole = editorUpload.size() == raw.totalSize && raw.totalSize > 0;
    editorUpload.close();
    uploadComplete = isWhole && LittleFS.rename(temporaryPath, "/www/" + lastPathPart());
  } else {
    if (editorUpload) editorUpload.close();
  }
}

void handleEditorFile() {
  if (uploadComplete) sendOk();
  else sendError(500, "STORAGE_ERROR", "Datei konnte nicht gespeichert werden");
  uploadComplete = false;
}

bool serveEditorFile(const String& name) {
  const String path = "/www/" + name + ".gz";
  if (!isEditorFileName((name + ".gz").c_str()) || !LittleFS.exists(path)) return false;
  const char* type = name.endsWith(".html") ? "text/html; charset=utf-8"
                   : name.endsWith(".js")   ? "text/javascript; charset=utf-8"
                   : name.endsWith(".css")  ? "text/css; charset=utf-8"
                   : name.endsWith(".svg")  ? "image/svg+xml"
                   : name.endsWith(".json") ? "application/json"
                   : name.endsWith(".woff2") ? "font/woff2"
                                            : "application/octet-stream";
  File file = LittleFS.open(path);
  server.sendHeader("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'");
  server.sendHeader("X-Content-Type-Options", "nosniff");
  server.sendHeader("Cache-Control", "no-cache");
  server.streamFile(file, type);
  file.close();
  return true;
}

// ---------- Routen ----------

// Ohne Editor-Dateien erscheint die Steuerseite von Sesame. Unter /classic ist sie immer erreichbar.
void handleStartPage() {
  // Windows sucht .local-Namen alle paar Sekunden neu und braucht dafür fast 3 Sekunden. Über die
  // IP-Adresse trifft diese Pause nie den Stopp-Knopf.
  if (server.hostHeader().equalsIgnoreCase(deviceHostname + ".local")) {
    server.sendHeader("Location", "http://" + server.client().localIP().toString() + "/");
    server.send(302, "text/plain", "");
    return;
  }
  if (!serveEditorFile("index.html")) handleRoot();
}

void handleOtherRequest() {
  if (server.method() != HTTP_GET || server.uri().startsWith("/api/")) {
    sendError(404, "NOT_FOUND", "Nicht gefunden");
  } else if (!serveEditorFile(server.uri().substring(1))) {
    server.sendHeader("Location", "/");  // öffnet auf Handys die Anmeldeseite des WLANs
    server.send(302, "text/plain", "");
  }
}

void refuseUnknownBody() {
  if (server.raw().status == RAW_START) acceptBody(0);
}

void registerRoutes() {
  static const char* headers[] = {"X-Firmware-SHA256"};
  server.collectHeaders(headers, 1);
  server.addMiddleware([](WebServer&, Middleware::Callback next) {
    if (isAllowed()) return next();
    sendError(401, "UNAUTHORIZED", "Anmeldung nötig");
    return true;
  });

  server.on("/", HTTP_GET, handleStartPage);
  server.on("/classic", HTTP_GET, handleRoot);
  server.on("/cmd", HTTP_GET, handleCommandWeb);
  server.on("/getSettings", HTTP_GET, handleGetSettings);
  server.on("/setSettings", HTTP_GET, handleSetSettings);

  server.on("/api/status", HTTP_GET, handleGetStatus);
  onBody("/api/session", HTTP_POST, handleLogin);
  onBody("/api/session", HTTP_DELETE, handleLogout);
  onBody("/api/stop", HTTP_POST, handleStop);
  onBody("/api/command", HTTP_POST, handleApiCommand);

  onBody("/api/storage/format", HTTP_POST, handleFormatStorage);
  onBody("/api/playback", HTTP_POST, handlePlayback);
  server.on("/api/motions", HTTP_GET, handleListMotions);
  server.on(UriBraces("/api/motions/{}"), HTTP_GET, handleGetMotion);
  onBody(UriBraces("/api/motions/{}"), HTTP_PUT, handlePutMotion);
  onBody(UriBraces("/api/motions/{}"), HTTP_DELETE, handleDeleteMotion);

  server.on("/api/wifi", HTTP_GET, handleWifiStatus);
  server.on("/api/wifi/scan", HTTP_GET, handleWifiScan);
  onBody("/api/wifi", HTTP_PUT, handleWifiConnect);
  onBody("/api/wifi", HTTP_DELETE, handleWifiForget);

  server.on("/api/firmware", HTTP_POST, handleFirmware, receiveFirmware);
  server.on(UriBraces("/api/editor-files/{}"), HTTP_PUT, handleEditorFile, receiveEditorFile);

  // Muss zuletzt stehen: fängt alles Übrige ab, auch Anfragen mit Inhalt.
  server.on(UriGlob("*"), HTTP_ANY, handleOtherRequest, refuseUnknownBody);
}

void updateRestart() {
  if (restartRequested && millis() - restartRequestedMs > 500) ESP.restart();
}
