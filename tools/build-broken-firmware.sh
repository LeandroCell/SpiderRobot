#!/usr/bin/env bash
# Baut die absichtlich kaputten Programme für tools/check-robot.mjs.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/bin:$PATH"
mkdir -p build
for kind in CRASH HANG; do
  work="$HOME/.cache/spider-robot-broken-$kind"
  arduino-cli compile --no-color --build-path "$work" \
    -b esp32:esp32:lolin_s2_mini:CDCOnBoot=default,PartitionScheme=default \
    --build-property "compiler.cpp.extra_flags=-DBROKEN_$kind -I$PWD/firmware/spider-robot" firmware/test/broken-start
  cp "$work/broken-start.ino.bin" "build/broken-${kind,,}.bin"
done
