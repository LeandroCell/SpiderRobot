#!/usr/bin/env bash
# Übersetzt die Firmware-Logik für den PC und testet sie ohne Chip.
set -euo pipefail
cd "$(dirname "$0")/../firmware/test"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
for test in *-test.cpp; do
  g++ -std=c++17 -Wall -Wextra -Werror -D_GLIBCXX_ASSERTIONS -fsanitize=undefined -fsanitize-trap=undefined -I stubs "$test" -o "$out/${test%.cpp}" &
done
for job in $(jobs -p); do wait "$job"; done
for test in "$out"/*-test; do "$test"; done
