#pragma once
// Neue Firmware gilt erst, wenn confirmFirmware() aufgerufen wurde. Sonst kehrt der Chip beim nächsten
// Neustart zur alten zurück. Der Timer löst ihn aus und läuft auch, wenn das Programm hängt.

#include <esp_ota_ops.h>
#include <esp_system.h>
#include <esp_timer.h>

static bool firmwareUnconfirmed = false;

// Verhindert, dass der Arduino-Core neue Firmware sofort für gut erklärt.
extern "C" bool verifyRollbackLater() {
  return true;
}

// Als Erstes in setup() aufrufen.
inline void startFirmwareCheck(uint32_t confirmWithinMs) {
  esp_ota_img_states_t state;
  firmwareUnconfirmed = esp_ota_get_state_partition(esp_ota_get_running_partition(), &state) == ESP_OK &&
                        state == ESP_OTA_IMG_PENDING_VERIFY;
  if (!firmwareUnconfirmed) return;
  esp_timer_create_args_t config = {};
  config.callback = [](void*) {
    if (firmwareUnconfirmed) esp_restart();
  };
  config.name = "firmware-check";
  esp_timer_handle_t timer;
  if (esp_timer_create(&config, &timer) == ESP_OK) esp_timer_start_once(timer, confirmWithinMs * 1000ull);
}

inline void confirmFirmware() {
  if (!firmwareUnconfirmed) return;
  firmwareUnconfirmed = false;
  esp_ota_mark_app_valid_cancel_rollback();
}
