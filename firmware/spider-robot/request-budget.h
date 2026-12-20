#pragma once
// Obergrenze für Zeit und Menge einer Anfrage. Ohne sie könnte ein langsamer oder riesiger Absender
// den Webserver festhalten, und mit ihm den Stopp.

#include <Arduino.h>

class RequestBudget {
public:
  static constexpr size_t MAX_BYTES = 20 * 1024;
  static constexpr unsigned long MAX_MS = 3000;
  static constexpr unsigned long MAX_SILENCE_MS = 500;  // Browser öffnen Verbindungen auf Vorrat

  void begin(unsigned long now) {
    startMs = now;
    bytes = 0;
    maxBytes = MAX_BYTES;
    maxMs = MAX_MS;
  }

  // Nur für angemeldete Uploads.
  void allow(size_t moreBytes, unsigned long durationMs) {
    maxBytes = bytes + moreBytes;
    maxMs = durationMs;
  }

  void count(size_t received) { bytes += received; }
  bool isUsedUp(unsigned long now) const { return bytes >= maxBytes || now - startMs > maxMs; }
  bool isSilent(unsigned long now) const { return bytes == 0 && now - startMs > MAX_SILENCE_MS; }

private:
  unsigned long startMs = 0;
  unsigned long maxMs = MAX_MS;
  size_t bytes = 0;
  size_t maxBytes = MAX_BYTES;
};
