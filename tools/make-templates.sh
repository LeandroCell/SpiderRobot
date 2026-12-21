#!/usr/bin/env bash
# Erzeugt editor/templates.json aus den Sesame-Bewegungen.
set -euo pipefail
cd "$(dirname "$0")/../firmware/test"
out=$(mktemp)
trap 'rm -f "$out"' EXIT
g++ -std=c++17 -I stubs templates-test.cpp -o "$out"
"$out" --write
