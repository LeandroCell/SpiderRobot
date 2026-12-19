# Spec: SpiderRobot – V1

Status: freigegeben am 2026-12-19

## Ziel

Eigene Software für einen vierbeinigen Laufroboter, aufbauend auf der Firmware von
[Sesame](https://github.com/dorianborian/sesame-robot). Eigene Bewegungen und Gesichter entstehen
in einem Editor im Browser und kommen per WLAN auf den Roboter, ohne neu zu flashen.

**Nutzer:** der Entwickler und sein Kollege, der die Hardware baut.

**Ausgangslage:** Vorhanden ist nur der Chip (Lolin S2 Mini), noch keine Servos und kein Display.
Alles muss ohne sie entwickelt und getestet werden können.

### Was man damit tun kann

1. Editor mit Laptop oder Handy im WLAN öffnen, ohne Installation.
2. Eine Bewegung aus Posen zusammensetzen und an einem 3D-Roboter ansehen.
3. Eine mitgelieferte Sesame-Bewegung kopieren und verändern.
4. Die Bewegung auf den Roboter laden, abspielen und jederzeit stoppen.
5. Ein eigenes Gesicht malen, auch animiert, und einer Bewegung zuordnen.
6. Die Firmware per WLAN aktualisieren, während der Chip im Case liegt.

## Reihenfolge

| Etappe | Inhalt | Braucht Hardware? |
|---|---|---|
| M1 Grundlage | Sesame-Firmware übernehmen, Heimnetz speichern, Passwort, Firmware-Update per WLAN | nur Chip |
| M2 Bewegungen | Datenformat, Abspielen auf dem Chip, Editor mit 3D-Vorschau | nur Chip |
| M3 Gesichter | Mal-Editor, Speichern, Anzeigen, Zuordnen zu Bewegungen | Chip; echte Anzeige erst mit Display |

## Anforderungen

### Grundlage (M1)

- Alle 19 Bewegungen, alle Gesichter und die bisherige Steuerung von Sesame bleiben erhalten.
- Der Roboter verbindet sich nach jedem Neustart selbst mit dem Heimnetz. Sesame vergisst die
  Zugangsdaten bisher beim Neustart, das wird ergänzt.
- Ist das Heimnetz nicht erreichbar, bleibt das eigene WLAN des Roboters nutzbar.
- Firmware und Editor lassen sich per WLAN aktualisieren. Ein abgebrochenes oder ungültiges Update
  lässt die bisherige Firmware weiterlaufen. USB bleibt die Notlösung.

### Bewegungen (M2)

- Eine Bewegung hat einen Namen und 1 bis 64 Posen. Eine Pose besteht aus 8 Winkeln (0 bis 180 Grad),
  einer Dauer (20 bis 10.000 ms) und wahlweise einem Gesicht.
- Eine Bewegung läuft einmal, mehrmals oder bis zum Stopp.
- Der Roboter speichert mindestens 32 eigene Bewegungen dauerhaft.
- Stopp ist immer sichtbar. Danach gibt der Roboter keine neuen Servo-Befehle mehr aus und bleibt
  in der letzten Pose.
- Zwischen zwei Servo-Befehlen bleibt die Pause von Sesame (Standard 20 ms) zum Schutz der
  Stromversorgung erhalten. Die Vorschau rechnet sie mit ein.
- Der Roboter meldet seine aktuellen Soll-Winkel. So lässt sich das Abspielen ohne Servos prüfen.
- Der Editor kann ohne Roboter arbeiten, Änderungen rückgängig machen und Bewegungen als Datei
  sichern und laden.
- Die 3D-Vorschau zeigt Beinstellungen, aber keine Physik. Sie sagt nicht voraus, ob der Roboter umkippt.

### Gesichter (M3)

- Schwarz-weiß, 128×64 Pixel, 1 bis 6 Bilder je Gesicht.
- Werkzeuge: Stift, Radierer, Linie, Füllen, Spiegeln, Rückgängig.
- Vorhandene Sesame-Gesichter dienen als Vorlage.

### Sicherheit

- Laden, Löschen, Abspielen, Einstellungen, WLAN-Daten und Updates verlangen ein Passwort.
  **Stopp funktioniert immer ohne Passwort.**
- Das Standardpasswort `12345678` entfällt. Ohne eigenes Passwort lässt sich die Firmware nicht bauen.
- Der Chip prüft alle empfangenen Daten selbst. Ungültige Daten werden vollständig abgelehnt.
- Fremde Webseiten im selben Browser dürfen keine Befehle auslösen.
- Bekannte Grenze: Die Verbindung ist unverschlüsseltes HTTP. Der Roboter gehört nur ins eigene
  Netz und darf nicht aus dem Internet erreichbar sein.

## Technik

| Teil | Wahl | Grund |
|---|---|---|
| Firmware | Arduino C++, ESP32-Core 3.3.13, ESP32Servo 3.0.9 | nachweislich kompilierbar |
| Speicher | LittleFS auf der vorhandenen 1,4-MB-Partition | die Firmware belegt schon 86 % ihres Platzes |
| Editor | JavaScript-Module ohne Übersetzungsschritt, Three.js für 3D | wenige Werkzeuge, läuft direkt vom Chip |
| Tests | `node --test`, Playwright mit installiertem Chrome, g++ für Firmware-Logik | schnell und ohne Roboter nutzbar |

Firmware und C++-Tests laufen in Fedora (WSL), weil Windows Smart App Control arduino-cli blockiert.
Für Editor und Tests muss Node.js (LTS) unter Windows installiert werden.

## Befehle

Diese Befehle entstehen mit dem Gerüst:

```text
npm run dev        Editor auf dem Laptop, mit simuliertem Roboter
npm test           alle schnellen Tests (Editor und Firmware-Logik)
npm run test:e2e   Abläufe im Browser durchklicken
npm run build:fw   Firmware und Editor-Abbild in Fedora bauen
npm run check      alle Prüfungen zusammen
```

## Projektstruktur

```text
firmware/spider-robot/   Firmware, übernommen von Sesame und erweitert
firmware/test/           C++-Tests der Logik, laufen ohne Chip
editor/                  Browser-Editor
editor/test/             Tests der Editor-Logik
e2e/                     Browser-Tests mit Playwright
tools/                   Entwicklungsserver mit simuliertem Roboter, Build-Skripte
docs/                    Entscheidungen (ADRs) und Anleitung
tasks/                   Plan und Aufgabenliste
```

## Stil

Code und Bezeichner auf Englisch, Oberfläche und Dokumentation auf Deutsch. Logik liegt getrennt von
Oberfläche und Hardware, damit sie testbar ist:

```js
export function isValidPose(pose) {
  return (
    pose.angles.length === SERVO_COUNT &&
    pose.angles.every((a) => Number.isInteger(a) && a >= 0 && a <= 180) &&
    pose.durationMs >= MIN_POSE_MS &&
    pose.durationMs <= MAX_POSE_MS
  );
}
```

## Teststrategie

- **Logik:** Datenprüfung, Zeitablauf und Rückgängig testgetrieben entwickeln.
- **Gleiche Beispiele auf beiden Seiten:** Editor und Firmware prüfen dieselben gültigen und ungültigen
  Beispieldateien, damit beide dasselbe Format verstehen.
- **Browser:** Bewegung erstellen, ansehen, laden, abspielen und stoppen, gegen den simulierten Roboter.
- **Echter Chip:** am Ende jeder Etappe laden, abspielen, stoppen, neu starten und aktualisieren.
- **Mit Servos und Display:** erst, wenn die Hardware da ist. Bis dahin gilt dieser Teil als ungetestet.

## Grenzen

- **Immer:** Tests vor jedem Commit, Lizenzhinweise von Sesame erhalten, Änderungen an übernommenen
  Dateien kennzeichnen.
- **Vorher fragen:** neue Abhängigkeiten, Änderungen am Datenformat nach M2, Push, Veröffentlichung.
- **Nie:** WLAN-Daten oder Passwörter committen (das Repo ist öffentlich), Tests abschwächen,
  Cloud-Dienste oder Tracking einbauen.

## Recht

- Sesame steht unter Apache 2.0. Lizenztext, Urheberhinweise und eine Kennzeichnung der Änderungen
  kommen ins Repo. Weitere Bibliotheken werden vor der Aufnahme geprüft.
- V1 speichert an persönlichen Daten nur die WLAN-Zugangsdaten, und zwar auf dem Chip.
- Der Editor läuft nur im eigenen Netz. Würde er später öffentlich ins Internet gestellt, müssten
  Impressum und Datenschutzerklärung geprüft werden.

## Fertig, wenn

1. Eine neue Bewegung lässt sich ohne Flashen im Browser erstellen, laden und abspielen.
2. Nach dem Klick auf „Abspielen“ meldet der echte Chip im Heimnetz innerhalb von 1 Sekunde den Start.
3. Der Chip gibt spätestens 100 ms nach Empfang von „Stopp“ keine Servo-Befehle mehr aus.
4. Eigene Bewegungen, Gesichter und das Heimnetz sind nach einem Neustart noch da.
5. Ein Firmware-Update per WLAN gelingt, und ein abgebrochenes lässt die alte Version weiterlaufen.
6. Ohne Passwort lässt sich nur der Status lesen und stoppen.
7. Die gemeldeten Soll-Winkel einer Testbewegung stimmen mit dem Editor überein.
8. Alle 19 Sesame-Bewegungen lassen sich weiterhin starten.
9. Der Editor ist auf Laptop und Handy bedienbar, auch per Tastatur.

## Nicht in V1

- Physik in der Vorschau: aufwendig und ohne echten Roboter nicht überprüfbar.
- Weiche Übergänge zwischen Posen: erst mit echten Servos sinnvoll einzustellen.
- Kalibrierung der Servos in der Oberfläche: braucht die Hardware.
- Sprachsteuerung, Sensoren, Fernzugriff über das Internet: eigene Vorhaben.

## Offene Punkte

- Die Maße des 3D-Modells werden zunächst vereinfacht und später an den echten Roboter angepasst.
