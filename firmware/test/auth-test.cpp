#include "Arduino.h"
#include "check.h"
#include "../spider-robot/session-auth.h"
#include "../spider-robot/request-budget.h"
#include "../spider-robot/request-rules.h"

static const uint64_t HOUR = 3600ull * 1000;
static uint32_t counter = 1;
static uint32_t nextRandom() { return counter++; }

static std::string login(SessionAuth& auth, const char* password, uint64_t now) {
  char token[SessionAuth::TOKEN_LENGTH + 1] = "";
  return auth.login(password, now, token) == LoginResult::Ok ? token : "";
}

int main() {
  {
    SessionAuth auth("right password", nextRandom);
    char token[SessionAuth::TOKEN_LENGTH + 1];
    CHECK(auth.login("wrong", 0, token) == LoginResult::WrongPassword);
    CHECK(auth.login("", 0, token) == LoginResult::WrongPassword);
    CHECK(auth.login("right password!", 0, token) == LoginResult::WrongPassword);
    CHECK(!auth.isValid("", 0));
    CHECK(!auth.isValid("Bearer ", 0));
    CHECK(!auth.isValid("Bearer 00000000000000000000000000000000", 0));

    const std::string valid = login(auth, "right password", 1000);
    CHECK(valid.size() == 32);
    CHECK(auth.isValid(("Bearer " + valid).c_str(), 1000));
    CHECK(!auth.isValid(valid.c_str(), 1000));
    CHECK(!auth.isValid(("Bearer " + valid + "0").c_str(), 1000));
    CHECK(auth.isValid(("Bearer " + valid).c_str(), 1000 + 12 * HOUR - 1));
    CHECK(!auth.isValid(("Bearer " + valid).c_str(), 1000 + 12 * HOUR));
  }
  {  // Sperre nach fünf Fehlversuchen, auch für das richtige Passwort
    SessionAuth auth("right password", nextRandom);
    char token[SessionAuth::TOKEN_LENGTH + 1];
    for (int i = 0; i < 5; i++) CHECK(auth.login("wrong", 1000, token) == LoginResult::WrongPassword);
    CHECK(auth.login("right password", 1000, token) == LoginResult::Locked);
    CHECK(auth.login("right password", 30999, token) == LoginResult::Locked);
    CHECK(auth.login("right password", 31000, token) == LoginResult::Ok);
    for (int i = 0; i < 4; i++) CHECK(auth.login("wrong", 40000, token) == LoginResult::WrongPassword);
    CHECK(auth.login("right password", 40000, token) == LoginResult::Ok);
  }
  {  // Vier Geräte gleichzeitig, das fünfte verdrängt das älteste
    SessionAuth auth("right password", nextRandom);
    std::string tokens[5];
    for (int i = 0; i < 5; i++) tokens[i] = "Bearer " + login(auth, "right password", 1000 + i);
    CHECK(!auth.isValid(tokens[0].c_str(), 2000));
    for (int i = 1; i < 5; i++) CHECK(auth.isValid(tokens[i].c_str(), 2000));
  }

  CHECK(isPublicRequest(true, "/api/status", false));
  CHECK(isPublicRequest(false, "/api/stop", false));
  CHECK(isPublicRequest(false, "/api/session", false));
  CHECK(isPublicRequest(true, "/cmd", true));
  CHECK(isPublicRequest(true, "/", false));
  CHECK(isPublicRequest(true, "/app.js", false));
  CHECK(!isPublicRequest(true, "/cmd", false));
  CHECK(!isPublicRequest(true, "/getSettings", false));
  CHECK(!isPublicRequest(true, "/setSettings", false));
  CHECK(!isPublicRequest(true, "/api/wifi", false));
  CHECK(!isPublicRequest(true, "/api/new-route", false));
  CHECK(!isPublicRequest(false, "/api/status", false));
  CHECK(!isPublicRequest(false, "/api/firmware", false));
  CHECK(!isPublicRequest(false, "/", false));

  CHECK(isEditorFileName("index.html.gz"));
  CHECK(isEditorFileName("robot-client.js.gz"));
  CHECK(!isEditorFileName(""));
  CHECK(!isEditorFileName(".gz"));
  CHECK(!isEditorFileName("index.html"));
  CHECK(!isEditorFileName("../a.js.gz"));
  CHECK(!isEditorFileName("a/b.js.gz"));
  CHECK(!isEditorFileName("a..js.gz"));
  CHECK(!isEditorFileName("A.js.gz"));
  CHECK(!isEditorFileName("this-name-is-much-longer-than-forty-characters.js.gz"));

  CHECK(isWifiInput("Heimnetz", ""));
  CHECK(isWifiInput("Heimnetz", "12345678"));
  CHECK(!isWifiInput("", "12345678"));
  CHECK(!isWifiInput("123456789012345678901234567890123", "12345678"));
  CHECK(!isWifiInput("Heimnetz", "1234567"));
  CHECK(!isWifiInput("Heimnetz", std::string(64, 'x').c_str()));

  {  // Auch ein Absender, der alle paar Sekunden ein Byte schickt, wird beendet
    RequestBudget budget;
    budget.begin(1000);
    CHECK(!budget.isSilent(1500));
    CHECK(budget.isSilent(1501));
    budget.count(1);
    CHECK(!budget.isSilent(3000));
    CHECK(!budget.isUsedUp(4000));
    CHECK(budget.isUsedUp(4001));
    budget.begin(5000);
    budget.count(RequestBudget::MAX_BYTES - 1);
    CHECK(!budget.isUsedUp(5000));
    budget.allow(1000, 60000);
    budget.count(999);
    CHECK(!budget.isUsedUp(60000));
    budget.count(1);
    CHECK(budget.isUsedUp(60000));
    budget.begin(70000);
    CHECK(!budget.isUsedUp(70000));
    budget.count(RequestBudget::MAX_BYTES);
    CHECK(budget.isUsedUp(70000));
  }

  CHECK(!isPublicRequest(true, "/api/motions", false));
  CHECK(!isPublicRequest(true, "/api/motions/wave", false));
  CHECK(isMotionId("a"));
  CHECK(isMotionId("winken-2"));
  CHECK(isMotionId("abcdefghijklmnopqrstuvwxyz-12345"));
  for (const char* id : {"", "abcdefghijklmnopqrstuvwxyz-123456", "A", "a_b", "a.b", ".upload", "../a", "a/b", "a b", "ä"}) {
    CHECK(!isMotionId(id));
  }

  CHECK(isSesameCommand("wave"));
  CHECK(isSesameCommand("right"));
  CHECK(!isSesameCommand("stop"));
  CHECK(!isSesameCommand(""));

  std::puts("ok auth-test");
}
