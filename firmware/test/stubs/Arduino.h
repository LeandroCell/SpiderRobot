#pragma once
// Gerade genug Arduino, um die Firmware-Logik auf dem PC zu übersetzen.
#include <algorithm>
#include <cstdint>
#include <cstring>
#include <string>

struct String : std::string {
  using std::string::string;
  String(const std::string& s = "") : std::string(s) {}
};
#define F(text) text
#define constrain(value, low, high) std::min(std::max(value, low), high)
struct SerialStub {
  template <typename T> void println(const T&) {}
};
inline SerialStub Serial;

unsigned long millis();
