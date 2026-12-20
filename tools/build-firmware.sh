#!/usr/bin/env bash
# Baut die Firmware für den Lolin S2 Mini. Unter Windows über "npm run build:fw" in WSL.
set -euo pipefail
MAX_PERCENT=95
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/bin:$PATH"
work="$HOME/.cache/spider-robot-build"
log=$(mktemp)
trap 'rm -f "$log"' EXIT

arduino-cli compile --no-color --build-path "$work" \
  -b esp32:esp32:lolin_s2_mini:CDCOnBoot=default,PartitionScheme=default \
  firmware/spider-robot 2>&1 | tee "$log"

percent=$(sed -nE 's/^Sketch uses [0-9]+ bytes \(([0-9]+)%\).*/\1/p' "$log")
if [ -z "$percent" ] || [ "$percent" -gt "$MAX_PERCENT" ]; then
  echo "Programmspeicher zu ${percent:-?} % belegt, erlaubt sind $MAX_PERCENT %." >&2
  exit 1
fi

mkdir -p build
cp "$work/spider-robot.ino.bin" build/firmware.bin
cp "$work/spider-robot.ino.merged.bin" build/firmware-usb.bin
echo "Fertig: build/firmware.bin (WLAN) und build/firmware-usb.bin (USB, Adresse 0x0)"
