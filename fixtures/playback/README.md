# Erwarteter Ablauf der Beispielbewegungen

Zu jeder Datei in `../motions/valid` gehört eine gleichnamige Textdatei. `editor/test/playback.test.js` und
`firmware/test/motion-player-test.cpp` prüfen beide dagegen.

- `gap 20`: Pause zwischen zwei Servo-Befehlen in ms
- `300 servo 6 90`: nach 300 ms fährt Servo 6 (Zählung ab 0, Reihenfolge wie im Datenformat) auf 90 Grad
- `0 face happy`: das Gesicht wechselt
- `1600 end`: die Bewegung ist zu Ende. Fehlt die Zeile, läuft sie bis zum Stopp weiter.
