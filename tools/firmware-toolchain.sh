#!/usr/bin/env bash
# Installiert arduino-cli, ESP32-Core und Bibliotheken in fester Version, nur im Benutzerordner.
set -euo pipefail
CLI_VERSION=1.6.1
export PATH="$HOME/.local/bin:$PATH"
export ARDUINO_BOARD_MANAGER_ADDITIONAL_URLS=https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json

if [ "$(arduino-cli version 2>/dev/null | grep -o "Version: $CLI_VERSION ")" = "" ]; then
  archive="arduino-cli_${CLI_VERSION}_Linux_64bit.tar.gz"
  base="https://github.com/arduino/arduino-cli/releases/download/v${CLI_VERSION}"
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  curl -sSLf -o "$tmp/$archive" "$base/$archive"
  curl -sSLf -o "$tmp/checksums.txt" "$base/${CLI_VERSION}-checksums.txt"
  (cd "$tmp" && grep " $archive\$" checksums.txt | sha256sum -c -)
  mkdir -p "$HOME/.local/bin"
  tar -xzf "$tmp/$archive" -C "$HOME/.local/bin" arduino-cli
fi

arduino-cli core update-index
arduino-cli core install esp32:esp32@3.3.13
arduino-cli lib install "ESP32Servo@3.0.9" "Adafruit SSD1306@2.5.18" "Adafruit GFX Library@2.0.1" "Adafruit BusIO@1.17.4" "ArduinoJson@7.4.3"
