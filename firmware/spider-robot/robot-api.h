#pragma once
// HTTP-Schnittstelle von SpiderRobot: Anmeldung, Stopp, WLAN und Updates.
// Wird mitten in spider-robot.ino eingebunden und nutzt dessen globale Variablen.

#include <ArduinoJson.h>
#include <LittleFS.h>
#include <Update.h>
#include <esp_app_desc.h>
#include <esp_ota_ops.h>
#include <esp_random.h>
#include <esp_timer.h>
#include <uri/UriBraces.h>
#include <uri/UriGlob.h>
#include "request-rules.h"
#include "session-auth.h"

static const int MAX_BODY_BYTES = 16 * 1024;
static const size_t RESERVED_FOR_USER_DATA = 512 * 1024;
static const unsigned long CONFIRM_FIRMWARE_WITHIN_MS = 5 * 60 * 1000;

SessionAuth auth(ROBOT_PASSWORD, esp_random);
String requestBody;
bool uploadComplete = false;
File editorUpload;
bool firmwareUnconfirmed = false;
unsigned long restartRequestedMs = 0;  // 0 = kein Neustart geplant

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

// Der Webserver liest den Inhalt einer Anfrage, bevor er den Handler aufruft. Deshalb muss die
// Ablehnung schon hier passieren, sonst könnte jeder im Netz den Arbeitsspeicher füllen.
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
    requestBody.concat(raw.buf, raw.currentSize);
  } else if (raw.status == RAW_ABORTED) {
    requestBody = "";  // könnte ein Passwort enthalten
  }
}

void onBody(const char* uri, HTTPMethod method, void (*handler)()) {
  server.on(uri, method, [handler]() {
    handler();
    requestBody = "";
  }, collectBody);
}

// ---------- Anmeldung ----------

void handleLogin() {
  JsonDocument request;
  if (deserializeJson(request, requestBody) || !request["password"].is<const char*>()) {
    sendError(400, "INVALID_JSON", "Passwort fehlt");
    return;
  }
  char token[SessionAuth::TOKEN_LENGTH + 1];
  switch (auth.login(request["password"], nowMs(), token)) {
    case LoginResult::Ok:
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
      currentCommand = command;
      exitIdle();
    }
  }
  recordInput();
  sendOk();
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

// Verhindert, dass der Arduino-Core neue Firmware sofort für gut erklärt.
extern "C" bool verifyRollbackLater() {
  return true;
}

String firmwareBuildId() {
  const uint8_t* hash = esp_app_get_description()->app_elf_sha256;
  char id[17];
  for (int i = 0; i < 8; i++) snprintf(id + i * 2, 3, "%02x", hash[i]);
  return id;
}

// Neue Firmware gilt erst, wenn WLAN und Webserver nachweislich laufen. Sonst kehrt der Chip zur
// alten zurück: nach Ablauf der Frist oder beim nächsten Neustart.
void confirmFirmware() {
  if (!firmwareUnconfirmed) return;
  firmwareUnconfirmed = false;
  esp_ota_mark_app_valid_cancel_rollback();
}

void receiveFirmware() {
  HTTPRaw& raw = server.raw();
  if (raw.status == RAW_START) {
    uploadComplete = false;
    const esp_partition_t* target = esp_ota_get_next_update_partition(nullptr);
    if (!acceptBody(target->size)) return;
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
  restartRequestedMs = millis() | 1;
  sendOk();
}

// ---------- Editor-Dateien ----------

void receiveEditorFile() {
  HTTPRaw& raw = server.raw();
  static const char* temporaryPath = "/www/.upload";
  if (raw.status == RAW_START) {
    uploadComplete = false;
    const size_t freeBytes = LittleFS.totalBytes() - LittleFS.usedBytes();
    const int available = freeBytes > RESERVED_FOR_USER_DATA ? freeBytes - RESERVED_FOR_USER_DATA : 0;
    if (!acceptBody(available)) return;
    if (!isEditorFileName(server.pathArg(0).c_str())) {
      refuseBody(422, "VALIDATION_ERROR", "Dateiname ist ungültig");
      return;
    }
    editorUpload = LittleFS.open(temporaryPath, "w", true);
  } else if (raw.status == RAW_WRITE) {
    if (editorUpload && editorUpload.write(raw.buf, raw.currentSize) != raw.currentSize) editorUpload.close();
  } else if (raw.status == RAW_END) {
    if (!editorUpload) return;
    const bool isWhole = editorUpload.size() == raw.totalSize && raw.totalSize > 0;
    editorUpload.close();
    uploadComplete = isWhole && LittleFS.rename(temporaryPath, "/www/" + server.pathArg(0));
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
  onBody("/api/stop", HTTP_POST, handleStop);
  onBody("/api/command", HTTP_POST, handleApiCommand);

  server.on("/api/wifi", HTTP_GET, handleWifiStatus);
  server.on("/api/wifi/scan", HTTP_GET, handleWifiScan);
  onBody("/api/wifi", HTTP_PUT, handleWifiConnect);
  onBody("/api/wifi", HTTP_DELETE, handleWifiForget);

  server.on("/api/firmware", HTTP_POST, handleFirmware, receiveFirmware);
  server.on(UriBraces("/api/editor-files/{}"), HTTP_PUT, handleEditorFile, receiveEditorFile);

  // Muss zuletzt stehen: fängt alles Übrige ab, auch Anfragen mit Inhalt.
  server.on(UriGlob("*"), HTTP_ANY, handleOtherRequest, refuseUnknownBody);
}

void setupFirmwareCheck() {
  esp_ota_img_states_t state;
  firmwareUnconfirmed = esp_ota_get_state_partition(esp_ota_get_running_partition(), &state) == ESP_OK &&
                        state == ESP_OTA_IMG_PENDING_VERIFY;
}

void updateFirmwareCheck() {
  if (restartRequestedMs != 0 && millis() - restartRequestedMs > 500) ESP.restart();
  if (firmwareUnconfirmed && millis() > CONFIRM_FIRMWARE_WITHIN_MS) esp_ota_mark_app_invalid_rollback_and_reboot();
}
