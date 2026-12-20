#pragma once
// Anmeldung mit Passwort und Token, siehe docs/decisions/003-anmeldung-mit-token.md.

#include <Arduino.h>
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

class SessionAuth {
public:
  static constexpr size_t TOKEN_LENGTH = 32;
  static constexpr uint32_t SESSION_SECONDS = 12 * 60 * 60;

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
  bool isValid(const char* authorization, uint64_t nowMs) const {
    if (strncmp(authorization, "Bearer ", 7) != 0) return false;
    for (const Session& session : sessions) {
      if (nowMs < session.expiresAtMs && secretEquals(session.token, authorization + 7)) return true;
    }
    return false;
  }

private:
  static constexpr int MAX_FAILED_ATTEMPTS = 5;
  static constexpr uint64_t LOCK_MS = 30000;
  struct Session {
    char token[TOKEN_LENGTH + 1] = "";
    uint64_t expiresAtMs = 0;  // 0 = frei
  };

  const char* password;
  uint32_t (*randomSource)();
  Session sessions[4];
  int failedAttempts = 0;
  uint64_t lockedUntilMs = 0;
};
