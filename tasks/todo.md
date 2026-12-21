# Aufgaben SpiderRobot V1

Für jede Aufgabe gilt: Tests zuerst, `npm run check` grün, Änderungen gelesen, lokal committet.
„Sicherheit“ heißt: sofort durch `pruefer` prüfen lassen.

## Gerüst

- [x] **T1 Werkzeuge und Projektstruktur**
  - Fertig: Node 26 installiert. `npm test` und `npm run check` laufen, Lizenz und Sesame-Hinweise liegen im Repo.
  - Prüfen: `npm run check`
- [x] **T2 Sesame-Firmware übernehmen und bauen**
  - Fertig: unveränderte Kopie ist ein eigener Commit. `npm run setup` erzeugt `secrets.h`,
    ohne sie bricht der Build ab. `npm run build:fw` baut und prüft die Größe.
  - Prüfen: Build mit und ohne `secrets.h`
  - Braucht: T1
- [x] **T3 Minimaler Durchstich**
  - Fertig: Eine Editor-Seite zeigt den Status aus `GET /api/status`, vom simulierten Roboter und vom Chip.
    Ein Playwright-Test klickt sie durch.
  - Prüfen: `npm run test:e2e`
  - Braucht: T2
- [x] **T4 Automatische Prüfungen auf GitHub**
  - Fertig: Workflow führt alle Prüfungen und den Firmware-Build aus. Veröffentlicht nichts.
  - Prüfen: erster Lauf nach genehmigtem Push
  - Braucht: T3

**Kontrollpunkt:** Gerüst startet, alle Tests grün.

## M1 Grundlage

- [x] **T5 Anmeldung (Sicherheit)**
  - Fertig: Ohne Token gehen nur Status und Stopp, auch über die alten Sesame-Adressen. Sperre nach 5 Fehlversuchen.
  - Prüfen: Schnittstellen-Tests mit fehlendem, falschem und abgelaufenem Token
  - Braucht: T3
- [x] **T6 Stopp gilt für alles**
  - Fertig: Nach Stopp folgt kein Servo-Befehl mehr, auch mitten in einer Sesame-Bewegung.
  - Prüfen: Test mit aufgezeichneten Befehlen für alle 19 Bewegungen
  - Braucht: T5
- [x] **T7 Heimnetz merken (Sicherheit)**
  - Fertig: Verbindung nach Neustart von selbst, Ersatz-WLAN bleibt nutzbar. Das Passwort wird nie ausgegeben.
  - Prüfen: am Chip neu starten, falsches Passwort testen
  - Braucht: T5
- [x] **T8 Firmware-Update per WLAN (Sicherheit)**
  - Fertig: Update gelingt. Abbruch, falsche Prüfsumme und nicht startende Firmware führen zur alten Version.
  - Prüfen: am Chip alle vier Fälle
  - Braucht: T7
- [x] **T9 Editor per WLAN aktualisieren (Sicherheit)**
  - Fertig: `npm run deploy` lädt Editor-Dateien, eigene Daten bleiben erhalten. Nach Abbruch genügt ein neuer Versuch.
  - Prüfen: Abbruch mitten im Hochladen
  - Braucht: T8

**Kontrollpunkt M1:** `pruefer`, Code-Review, Test am Chip, Bericht.

## M2 Bewegungen

- [x] **T10 Format und Beispieldateien**
  - Fertig: Editor und Firmware nehmen dieselben Dateien an und lehnen dieselben ab.
  - Prüfen: `npm test`
  - Braucht: T1
- [x] **T11 Zeitablauf und Abspieler**
  - Fertig: Beide Seiten liefern für jede Beispielbewegung dieselben Befehle zur selben Zeit. Stopp, Wiederholung und Endlos getestet.
  - Prüfen: `npm test`
  - Braucht: T10
- [x] **T12 Speichern auf dem Chip (Sicherheit)**
  - Fertig: 32 Bewegungen überstehen einen Neustart. Ein Stromausfall beim Speichern zerstört keine alte Datei.
  - Prüfen: Schnittstellen-Tests gegen Simulation und Chip
  - Braucht: T5, T10
- [x] **T13 Abspielen auf dem Chip**
  - Fertig: Start innerhalb von 1 Sekunde gemeldet, Stopp innerhalb von 100 ms, Soll-Winkel stimmen mit dem Editor überein.
  - Prüfen: Messskript am Chip
  - Braucht: T6, T11, T12
- [x] **T14 Vorlagen aus Sesame erzeugen**
  - Fertig: alle 19 Bewegungen als JSON, automatisch aus dem Sesame-Code aufgezeichnet.
  - Prüfen: Vergleich der Servo-Befehle
  - Braucht: T11
- [x] **T15 3D-Roboter**
  - Fertig: zeigt acht Winkel richtig an, auch live die Bewegung des verbundenen Roboters, drehbar mit Maus, Finger und Tastatur. Ohne WebGL erscheint ein Hinweis und der Editor bleibt nutzbar.
  - Prüfen: Grundstellung, Stand und einzelne Gelenke im Browser
  - Braucht: T3
- [x] **T16 Posen bearbeiten**
  - Fertig: Posen anlegen, kopieren, verschieben, löschen. Winkel und Dauer ändern. Rückgängig und Wiederholen.
  - Prüfen: Playwright mit Maus und nur mit Tastatur
  - Braucht: T10, T15
- [x] **T17 Vorschau abspielen**
  - Fertig: Leiste und 3D-Roboter laufen gleichzeitig, reduzierte Bewegung wird beachtet.
  - Prüfen: Playwright
  - Braucht: T11, T16
- [x] **T18 Bibliothek und Dateien**
  - Fertig: Bewegungen verwalten, Vorlagen kopieren, als Datei sichern und laden. Ungespeichertes geht nicht unbemerkt verloren.
  - Prüfen: Playwright
  - Braucht: T14, T16
- [x] **T19 Auf den Roboter**
  - Fertig: anmelden, laden, abspielen, stoppen im Browser. Verbindungsabbruch wird klar gemeldet.
  - Prüfen: Playwright gegen Simulation, dann am Chip
  - Braucht: T13, T17, T18

### Stand nach T14 (2026-12-21)

Auf dem Chip geprüft (ohne Servos und Display): Speichern, Neustart mit 32 Bewegungen, Abspielen, Stopp, Vorlagen.

Für T15 bis T19 vorhanden:

- `editor/motion.js`: `parseMotion(bytes)` prüft eine Datei und meldet Fehler auf Deutsch, dazu alle Grenzwerte.
- `editor/playback.js`: `motionCommands(motion, gapMs)` liefert Posen, Servo-Befehle und Gesichter mit Zeitpunkt.
  Endlose Bewegungen liefern endlos viele Ereignisse.
- `editor/templates.json`: die 19 Vorlagen als `[{ id, motion }]`.
- Schnittstelle `/api/motions` und `/api/playback`, auch im simulierten Roboter.

Entscheidungen, Einzelheiten in `plan.md`:

- Die Firmware liest Bewegungen mit einem eigenen strengen JSON-Leser (ADR-001).
- Eine Pose bewegt nur Servos, deren Winkel sich ändert. Nur die erste Pose stellt alle acht.
- Der Chip hält Kennungen und Namen im Arbeitsspeicher, weil das Lesen aller Dateien den Stopp aufhielt.
- Am Ende einer eigenen Bewegung bleiben Pose und Gesicht stehen, nur `idle` blinzelt.
- Einen unlesbaren Dateispeicher meldet der Chip nur (`storageReady` im Status). Formatiert wird von Hand,
  von selbst nur ein noch nie benutzter Speicher.

Offen:

- Speichern hält den Webserver bis zu 0,4 Sekunden auf, so lange wartet auch ein Stopp.
- Ein echter Stromausfall beim Speichern ist nur mit einer Attrappe getestet.
- Wer ohne Anmeldung eine große Seite abruft und nicht liest, kann den Webserver laut Quelltext länger als
  3 Sekunden aufhalten (seit M1, nicht nachgestellt).
- Am 2026-12-21 startete der Chip zweimal minutenlang alle ein bis zwei Sekunden neu, auch mit der richtigen
  Firmware. Nach dem Wechsel von USB-Kabel und Anschluss lief er 4 Minuten ohne Ausfall. Das spricht für die
  Stromversorgung, bewiesen ist es nicht. Tritt es wieder auf: `esp_reset_reason()` im Status ausgeben.

**Kontrollpunkt M2:** `pruefer`, Gestaltung im laufenden Programm, Handy, Test am Chip, Bericht. Erledigt am 2026-12-21.

### Stand nach M2 (2026-12-21)

`pruefer` hat T13 bis T19 geprüft und die Korrekturen gegengeprüft. Alle belegten Funde sind behoben und haben Tests.
Auf dem Chip (ohne Servos und Display) geprüft: Editor laden, abspielen, live ansehen, Stopp, Verbindungsabbruch, löschen.

Entscheidungen:

- Bewegungen liegen im Browser. Zu jeder merkt er sich die Fassung, die er zuletzt auf dem Roboter gesehen hat
  (`robotVersion`). Nur bei einer fremden Fassung fragt er vor dem Überschreiben.
- Stopp verwirft wartende und laufende Starts. „Rückgängig“ nach dem Löschen verfällt dagegen nie von selbst.
- Regler zeigen bei allen Beinen nach rechts dasselbe: Hüfte nach vorn, Knie nach oben.
- Die Vorschau rechnet fest mit 20 ms Servo-Pause, weil `/api/settings` fehlt.
- Der Abspieler führt je Durchlauf von `loop()` höchstens einen Befehl aus. Sonst hielten schnelle Gesichtswechsel
  mit Display den Webserver und damit Stopp auf.
- Die Reserve von 512 KB für eigene Bewegungen muss erst nach dem Ersetzen einer Editor-Datei wieder frei sein.

Offen:

- Mit Display ist der schnelle Gesichtswechsel nur im PC-Test nachgestellt, auf dem Chip nur ohne Display.
- Die Anmeldung über das Formular ist nur am simulierten Roboter geprüft, am Chip mit einem Token aus dem Skript.
- Nicht geprüft: echtes Handy, echter Screenreader, Firefox, Safari.
- Das Gesicht einer Pose steht nur als englischer Name da, bis T23 es auswählbar macht.
- Die Maße des 3D-Roboters sind vereinfacht.

## M3 Gesichter

- [ ] **T20 Format, Speichern, Anzeigen (Sicherheit)**
  - Fertig: Eigene Gesichter überstehen einen Neustart. Die Anzeige nutzt sie wie Sesame-Gesichter.
  - Prüfen: gemeinsame Beispiele, Schnittstellen-Tests
  - Braucht: T12
- [ ] **T21 Mal-Editor**
  - Fertig: Stift, Radierer, Linie, Füllen, Spiegeln, Rückgängig auf 128×64. Sesame-Gesichter als Vorlage.
  - Prüfen: Logik-Tests, Playwright mit Maus und Finger
  - Braucht: T20
- [ ] **T22 Mehrere Bilder je Gesicht**
  - Fertig: 1 bis 6 Bilder anlegen, ordnen und ansehen.
  - Prüfen: Playwright
  - Braucht: T21
- [ ] **T23 Gesichter in Bewegungen**
  - Fertig: Gesicht je Pose wählbar, in der Vorschau sichtbar. Ein gelöschtes Gesicht stört die Bewegung nicht.
  - Prüfen: Playwright, Status am Chip
  - Braucht: T19, T22

**Kontrollpunkt M3:** `pruefer`, Gestaltung, Bericht.

## Abschluss

- [ ] **T24 Abnahme**
  - Fertig: alle 9 Punkte aus `SPEC.md` einzeln belegt, README und Anleitung auf aktuellem Stand.
  - Prüfen: Programm mit Laptop, Handy und Chip wirklich benutzen
  - Braucht: T23
