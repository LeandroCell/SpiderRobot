// Absichtlich kaputte Firmware für tools/check-robot.mjs: stürzt ab oder hängt (BROKEN_HANG).
#include <Arduino.h>
#include "firmware-check.h"

void setup() {
  startFirmwareCheck(10000);
  delay(1000);
#ifdef BROKEN_HANG
  while (1);
#else
  abort();
#endif
}

void loop() {}
