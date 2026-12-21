#pragma once
// Anmeldung mit Passwort und Token, siehe docs/decisions/003-anmeldung-mit-token.md.

#include <Arduino.h>
#include <algorithm>
#include <cstdio>

enum class LoginResult { Ok, WrongPassword, Locked };

// Die Laufzeit hängt nur von der Eingabe ab, nicht davon, wie viele Zeichen stimmen.
inline bool secretEquals(const char* secret, const char* input) {
  const size_t secretLength = strlen(secret);
  const size_t inputLength = strlen(input);
  uint8_t difference = secretLength != inputLength;
  for (size_t i = 0; i < inputLength; i++) difference |= input[i] ^ secret[i % (secretLength + 1)];
  return difference == 0;
}

// Zum Aufbewahren über einen Neustart, die älteste Anmeldung zuerst. Freie Plätze sind leer.
struct SavedSessions {
  static constexpr size_t COUNT = 8;
  char tokens[COUNT][33];
};

class SessionAuth {
public:
  static constexpr size_t TOKEN_LENGTH = 32;
  static constexpr uint32_t SESSION_SECONDS = 30 * 24 * 60 * 60;

  // randomSource muss kryptografisch sichere Zufallszahlen liefern.
  SessionAuth(const char* password, uint32_t (*randomSource)()) : password(password), randomSource(randomSource) {}

  // Schreibt bei Erfolg ein neues Token nach tokenOut (TOKEN_LENGTH + 1 Zeichen).
  LoginResult login(const char* input, uint64_t nowMs, char* tokenOut) {
    if (nowMs < lockedUntilMs) return LoginResult::Locked;
    if (!secretEquals(password, input)) {
      if (++failedAttempts >= MAX_FAILED_ATTEMPTS) {
        failedAttempts = 0;
        lockedUntilMs = nowMs + LOCK_MS;
      }
      return LoginResult::WrongPassword;
    }
    failedAttempts = 0;

    Session* session = &sessions[0];
    for (Session& candidate : sessions) {
      if (candidate.expiresAtMs < session->expiresAtMs) session = &candidate;
    }
    for (size_t i = 0; i < TOKEN_LENGTH; i += 8) snprintf(session->token + i, 9, "%08x", (unsigned)randomSource());
    session->expiresAtMs = nowMs + SESSION_SECONDS * 1000ull;
    strcpy(tokenOut, session->token);
    return LoginResult::Ok;
  }

  // Erwartet den ganzen Header: "Bearer <token>".
  bool isValid(const char* authorization, uint64_t nowMs) const { return findSession(authorization, nowMs) >= 0; }

  // Liefert false, wenn es diese Anmeldung nicht gibt.
  bool logout(const char* authorization, uint64_t nowMs) {
    const int index = findSession(authorization, nowMs);
    if (index < 0) return false;
    sessions[index] = Session();
    return true;
  }

  SavedSessions save(uint64_t nowMs) const {
    // Nach dem Neustart laufen alle gleichzeitig ab. Nur die Reihenfolge sagt login() dann noch, welche alt ist.
    Session sorted[SavedSessions::COUNT];
    std::copy(std::begin(sessions), std::end(sessions), sorted);
    std::stable_sort(std::begin(sorted), std::end(sorted),
                     [](const Session& a, const Session& b) { return a.expiresAtMs < b.expiresAtMs; });
    SavedSessions saved = {};
    for (size_t i = 0; i < SavedSessions::COUNT; i++) {
      if (nowMs < sorted[i].expiresAtMs) strcpy(saved.tokens[i], sorted[i].token);
    }
    return saved;
  }

  // Der Chip kennt die Uhrzeit nicht. Deshalb beginnt die Gültigkeit nach einem Neustart von vorn.
  void restore(const SavedSessions& saved, uint64_t nowMs) {
    for (size_t i = 0; i < SavedSessions::COUNT; i++) {
      if (!isToken(saved.tokens[i])) continue;
      strcpy(sessions[i].token, saved.tokens[i]);
      sessions[i].expiresAtMs = nowMs + SESSION_SECONDS * 1000ull;
    }
  }

private:
  static constexpr int MAX_FAILED_ATTEMPTS = 5;
  static constexpr uint64_t LOCK_MS = 30000;
  struct Session {
    char token[TOKEN_LENGTH + 1] = "";
    uint64_t expiresAtMs = 0;  // 0 = frei
  };

  int findSession(const char* authorization, uint64_t nowMs) const {
    if (strncmp(authorization, "Bearer ", 7) != 0) return -1;
    for (size_t i = 0; i < SavedSessions::COUNT; i++) {
      if (nowMs < sessions[i].expiresAtMs && secretEquals(sessions[i].token, authorization + 7)) return i;
    }
    return -1;
  }

  static bool isToken(const char (&text)[TOKEN_LENGTH + 1]) {
    for (size_t i = 0; i < TOKEN_LENGTH; i++) {
      if (!((text[i] >= '0' && text[i] <= '9') || (text[i] >= 'a' && text[i] <= 'f'))) return false;
    }
    return text[TOKEN_LENGTH] == '\0';
  }

  const char* password;
  uint32_t (*randomSource)();
  Session sessions[SavedSessions::COUNT];
  int failedAttempts = 0;
  uint64_t lockedUntilMs = 0;
};
