# ADR-001: Bewegungen sind Daten, kein Programmcode

Status: angenommen · Datum: 2026-12-19

## Ausgangslage

In Sesame ist jede Bewegung eine C++-Funktion. Eine neue Bewegung bedeutet: kompilieren und flashen.
SpiderRobot soll neue Bewegungen per WLAN annehmen.

## Entscheidung

Bewegungen und Gesichter sind JSON-Dateien mit Versionsnummer im LittleFS-Speicher des Chips. Ein
Abspieler setzt sie in Servo-Befehle um. Editor und Firmware werden mit denselben Beispieldateien getestet.

## Alternativen

- **C++-Code erzeugen wie Sesame Studio:** verlangt für jede Änderung Kompilieren und Flashen.
- **Eigenes Binärformat:** kleiner, aber schwer zu lesen und zu prüfen. Platz ist genug da.
- **Skriptsprache auf dem Chip:** mächtiger, braucht aber mehr Speicher und ist schwerer abzusichern.

## Folgen

- Schleifen mit Bedingungen sind in V1 nicht möglich, nur Wiederholung.
- Die Regeln gibt es zweimal, in JavaScript und C++. Die gemeinsamen Beispiele verhindern, dass sie
  auseinanderlaufen.
- Die Firmware liest Bewegungen mit einem eigenen, strengen JSON-Leser statt mit ArduinoJson. ArduinoJson
  duldet Schreibweisen, die der Browser ablehnt, etwa einfache Anführungszeichen oder Text nach dem Ende.
