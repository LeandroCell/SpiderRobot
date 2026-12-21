# Plan: SpiderRobot V1

Quelle: [SPEC.md](../SPEC.md) · Aufgaben: [todo.md](todo.md) · Entscheidungen: [docs/decisions](../docs/decisions)

Status: freigegeben am 2026-12-20

## Überblick

Eine Bewegung ist eine kleine JSON-Datei. Der Editor erzeugt sie und spielt sie in der Vorschau ab,
der Chip prüft, speichert und spielt sie. Beide Seiten setzen dieselben Regeln um und werden mit
denselben Beispieldateien getestet.

```text
 Browser (Laptop/Handy)                     Chip (Lolin S2 Mini)
┌───────────────────────────┐   HTTP    ┌──────────────────────────────┐
│ Oberfläche                │  im WLAN  │ HTTP-Schicht: Login, Grenzen │
│   ├ Posen-Editor          │ ────────► │   ├ Formatprüfung            │
│   └ 3D-Vorschau           │           │   ├ Speicher (LittleFS)      │
│ Logik ohne Oberfläche     │ ◄──────── │   └ Abspieler ─► Servos      │
│   Format, Ablauf, Verlauf │  Status   │ Sesame: Posen, Gesichter     │
└───────────────────────────┘           └──────────────────────────────┘
            ▲ beim Entwickeln: simulierter Roboter mit derselben Schnittstelle
```

## Architektur

### Firmware

| Modul | Aufgabe | Ohne Chip testbar |
|---|---|---|
| `motion_format` | JSON prüfen und in eine Bewegung umwandeln, ganz oder gar nicht | ja |
| `motion_player` | aus der aktuellen Zeit den nächsten Servo-Befehl berechnen, Stopp | ja |
| `face_format` | Gesichter prüfen | ja |
| `store` | Dateien sicher schreiben: erst Zwischendatei, dann umbenennen | nein |
| `http_api` | Login, Größengrenzen, Antworten | teilweise |
| `network` | Heimnetz merken, Ersatz-WLAN, Update | nein |

Der Abspieler wartet nie. Er wird in jedem Durchlauf gefragt, was jetzt fällig ist. Deshalb bleibt
der Chip beim Abspielen erreichbar.

**Eingriff in Sesame:** Die Sesame-Bewegungen nehmen Stopp zwar an, senden aber bis zum Ende weiter
Servo-Befehle. Damit „höchstens 100 ms“ auch für sie gilt, prüft `setServoAngle` künftig eine
Stopp-Sperre. Das ist die einzige Stelle, durch die alle Servo-Befehle laufen.

### Editor

| Modul | Aufgabe |
|---|---|
| `motion` | Format, Prüfung, Zeitablauf (gleiche Regeln wie `motion_player`) |
| `history` | Rückgängig und Wiederholen |
| `draft`, `motion-edit` | geöffnete Bewegung und ihre Änderungen |
| `library` | eigene Bewegungen in diesem Browser |
| `robot-client` | einzige Stelle, die mit dem Roboter spricht |
| `robot-library` | gleicht Browser und Roboter ab, überschreibt nie unbemerkt eine fremde Fassung |
| `robot-motions` | Laden, Abspielen, Löschen auf dem Roboter, wartet bei Bedarf auf die Anmeldung |
| `robot-pose`, `robot-model`, `scene` | 3D-Roboter, kennt nur acht Winkel |
| `draft-view`, `pose-strip`, `pose-panel`, `library-panel`, `live-panel`, `robot-panel` | Oberfläche |
| `app` | verbindet alles, verdrahtet Stopp zuerst |

### Datenformat einer Bewegung

```json
{
  "version": 1,
  "name": "Winken",
  "repeat": 3,
  "poses": [
    { "angles": [135, 45, 45, 135, 0, 180, 0, 180], "durationMs": 300, "face": "happy" }
  ]
}
```

- Reihenfolge der Winkel wie in Sesame: R1, R2, L1, L2, R4, R3, L3, L4.
- `repeat`: 1 bis 100, `0` heißt bis zum Stopp. `face` ist freiwillig.
- `durationMs` zählt vom Beginn einer Pose bis zum Beginn der nächsten. Reicht die Zeit wegen der
  20-ms-Pausen zwischen den Servos nicht aus, dauert die Pose entsprechend länger.
- `name`: 1 bis 40 Unicode-Zeichen, keine Steuerzeichen, kein Leerzeichen am Anfang oder Ende.
- `face`: 1 bis 32 Zeichen aus `a-z`, `0-9`, `-` und `_` (Sesame nutzt Namen wie `idle_blink`). Ob es das Gesicht
  gibt, prüft das Format nicht.
- Die erste Pose stellt alle acht Servos, jede weitere nur die, deren Winkel sich ändert. Reihenfolge wie im
  Datenformat. So sind auch kurze Posen möglich.
- Blockiert etwas den Chip länger als eine Servo-Pause, verschiebt sich der restliche Ablauf. Posen werden
  weder übersprungen noch im Zeitraffer nachgeholt.
- Strenges JSON in UTF-8 ohne BOM. Zahlen nur als Ziffern, also weder `90.0` noch `1e2`.
- Unbekannte oder doppelte Felder, falsche Typen und Werte außerhalb der Grenzen führen zur Ablehnung.
- Dateien höchstens 16 KB. Die Kennung besteht aus `a-z`, `0-9` und `-`, höchstens 32 Zeichen.

### Schnittstelle

| Aufruf | Zweck | Passwort |
|---|---|---|
| `GET /api/status` | Zustand, laufende Bewegung, Soll-Winkel, Version | nein |
| `POST /api/stop` | sofort anhalten | nein |
| `POST /api/session` | mit Passwort anmelden, liefert ein Sitzungs-Token | – |
| `DELETE /api/session` | eigene Anmeldung beenden | – |
| `GET /api/motions` | Liste, höchstens 32 Einträge | ja |
| `GET`/`PUT`/`DELETE /api/motions/{id}` | lesen, speichern, löschen | ja |
| `POST /api/playback` | Bewegung starten, eigene oder von Sesame | ja |
| `GET`/`PUT`/`DELETE /api/faces/{id}` | wie bei Bewegungen | ja |
| `GET`/`PUT /api/settings` | Servo-Pause, Bildrate | ja |
| `GET`/`PUT`/`DELETE /api/wifi` | Netz anzeigen (ohne Passwort), setzen, vergessen | ja |
| `GET /api/wifi/scan` | Netze in der Nähe | ja |
| `POST /api/storage/format` | unlesbaren Dateispeicher neu einrichten, sonst abgelehnt | ja |
| `PUT /api/editor-files/{name}` | Editor aktualisieren | ja |
| `POST /api/firmware` | Firmware aktualisieren | ja |

Fehler haben immer dieselbe Form: `{"error":{"code":"VALIDATION_ERROR","message":"…"}}`.
`GET /api/motions` liefert `{"motions":[{"id":"winken","name":"Winken"}]}`. `name` ist `null`, wenn die Datei beschädigt
ist; so lässt sie sich noch löschen. Die Reihenfolge ist nicht festgelegt.

`POST /api/playback` nimmt `{"motion":"winken"}` für eine eigene oder `{"command":"wave"}` für eine
Sesame-Bewegung. Der Status nennt die laufende in `currentMotion` oder `currentCommand`. Eigene Bewegungen
spielt der Chip aus dem Arbeitsspeicher: Speichern oder Löschen ändert eine laufende nicht. Am Ende bleiben
letzte Pose und letztes Gesicht stehen.

`PUT` und `DELETE` dürfen gefahrlos wiederholt werden. Die alten Sesame-Adressen bleiben, verlangen
aber ebenfalls die Anmeldung; nur Stopp ist frei.

## Sicherheit

Schützenswert sind WLAN-Passwort, Firmware und die Kontrolle über die Servos.

| Gefahr | Schutz |
|---|---|
| Jemand im WLAN steuert den Roboter | Anmeldung für alles außer Status und Stopp |
| Passwort durchprobieren | nach 5 Fehlversuchen 30 Sekunden Sperre, Stopp bleibt möglich |
| Fremde Webseite löst Befehle aus | Token in eigenem Header, keine Freigabe für andere Seiten (CORS) |
| Manipulierte oder riesige Dateien | Größe vor dem Einlesen prüfen, strenge Formatprüfung, nur erlaubte Dateinamen |
| Schadcode über Namen im Editor | Texte nie als HTML einsetzen, strenge Content-Security-Policy |
| Anfrage hält den Webserver fest | höchstens 3 Sekunden und 20 KB je Anfrage, mehr nur für angemeldete Uploads |
| Defektes Update | Prüfsumme, zweiter Speicherplatz, automatische Rückkehr zur alten Version |
| Zugangsdaten im öffentlichen Repo | `secrets.h` steht in `.gitignore`, ein Test prüft auf versehentliche Aufnahme |

`npm run setup` erzeugt zwei zufällige Passwörter in `secrets.h`: eins für das Roboter-WLAN, eins für
die Steuerung. Das Heimnetz wird später im Browser eingetragen und nur auf dem Chip gespeichert.

**Bleibende Risiken:** Wer im selben WLAN ist, kann den Webserver mit vielen Anfragen ausbremsen, auch den
Stopp. Der Empfang jeder Anfrage endet aber nach 3 Sekunden. Beim Senden wartet der Chip länger, wenn der
Empfänger nicht liest. HTTP ist unverschlüsselt. Wer im selben WLAN mitliest, kann das Passwort sehen.
Wer den Chip in der Hand hat, kann ihn auslesen.

## Gestaltungsrichtung

- **Produkt:** Ein Editor, in dem zwei Leute einem vierbeinigen Roboter Bewegungen beibringen.
- **Charakter:** handwerklich, genau, ein bisschen verspielt.
- **Welt:** der Trickfilm-Tisch. Eine Figur wird Bild für Bild gestellt, daneben liegen Schneidematte
  und Ablaufbogen.
- **Besonderer Moment:** der 3D-Roboter auf einer Schneidematte mit Raster. Nur er bekommt Material,
  Licht und Farbe. Alles andere bleibt neutral.
- **Erkennungszeichen:** Jede Pose in der Leiste zeigt ein kleines Beinbild von oben. So liest man
  eine Bewegung wie einen Filmstreifen.

| Rolle | Hell | Dunkel | Kontrast |
|---|---|---|---|
| Hintergrund | `#FAFAFA` | `#141415` | – |
| Fläche | `#FFFFFF` | `#19191B` | – |
| Text | `#171717` | `#EDEDED` | – |
| Nebentext | `#525252` | `#A1A1A6` | 7,5 : 1 / 6,8 : 1 |
| Akzent, Schneidematten-Grün | `#1F6B4F` | `#7CC9A6` | 6,1 : 1 / 9,4 : 1 |
| Stopp | `#C62828` | `#F2777A` | 5,4 : 1 / 6,7 : 1 |

Schrift: IBM Plex Sans, Zahlen in IBM Plex Mono (beide OFL-Lizenz), vom Chip geladen, nicht von Google.

```text
Laptop                                        Handy
┌──────────┬───────────────────┬─────────┐    ┌──────────────┐
│ Bewe-    │                   │ Pose 3  │    │ Winken  [Ab] │
│ gungen   │   3D-Roboter      │ Beine   │    │ 3D-Roboter   │
│          │                   │ Dauer   │    │ Posenleiste  │
│          ├───────────────────┴─────────┤    │ Beine, Dauer │
│          │ [▷] Posen mit Beinbildern   │    ├──────────────┤
└──────────┴─────────────────────────────┘    │     STOPP    │
 Stopp immer sichtbar oben rechts             └──────────────┘
```

**Bedienung und Barrierefreiheit**

- Hell und dunkel folgen dem Gerät. Schrift lässt sich auf 200 % vergrößern, ohne dass etwas fehlt.
- Bedienflächen auf dem Handy mindestens 44×44, am Laptop mindestens 28×28 Punkte.
- Alles ist per Tastatur erreichbar, der Fokus ist sichtbar. Jeder Winkel lässt sich auch als Zahl eingeben.
- Farbe ist nie der einzige Hinweis. Bei reduzierter Bewegung startet nichts von selbst.
- Löschen lässt sich rückgängig machen, statt jedes Mal nachzufragen.

## Teststrategie

| Ebene | Womit | Was |
|---|---|---|
| Logik | `node --test`, g++ | Format, Zeitablauf, Verlauf, Grenzen |
| Gemeinsame Beispiele | JSON in `fixtures/` | beide Seiten nehmen dasselbe an und lehnen dasselbe ab |
| Schnittstelle | Node gegen den simulierten **und** den echten Roboter | dieselben Tests für beide |
| Browser | Playwright mit vorhandenem Chrome | die wichtigsten Abläufe, Tastatur, Handygröße |
| Echter Chip | Testskript über WLAN | Neustart, Update, Abbruch, Stoppzeit |

Die 19 Sesame-Bewegungen werden auf dem PC mit aufgezeichneten Servo-Befehlen ausgeführt. Daraus
entstehen die Vorlagen automatisch (`npm run templates`), nichts wird abgetippt. Eine Pose fasst die Befehle
zusammen, die Sesame ohne Pause nacheinander sendet. Innerhalb einer Pose gilt die Servo-Reihenfolge des
Datenformats, und Befehle, die nichts ändern, entfallen. Laufen und Drehen sind ein Schrittzyklus mit `repeat: 0`.

## Risiken

| Risiko | Folge | Umgang |
|---|---|---|
| Firmware-Platz reicht nicht (178 KB frei) | hoch | Größe bei jedem Build prüfen, Warnung ab 95 % |
| Langsame Verbindung blockiert den Webserver kurz | mittel | Servos halten dann ihre Stellung. Wird am echten Chip gemessen |
| Fehlerhafte Firmware kappt das WLAN | hoch | Version gilt erst nach erfolgreichem Start als gültig. USB als Notlösung |
| Bewegungen sehen gut aus, der echte Roboter kippt | mittel | in V1 bekannt, Feinabstimmung mit Hardware |
| Smart App Control blockiert Werkzeuge | mittel | Node und Chrome sind signiert, alles Unsignierte läuft in Fedora |
| Arbeitsspeicher wird knapp | mittel | feste Obergrenzen, freier Speicher steht im Status |

## Neue Abhängigkeiten

Mit der Planfreigabe genehmigt:

| Paket | Wofür | Lizenz |
|---|---|---|
| Node.js 26 LTS | Tests, Entwicklungsserver | MIT |
| Three.js 0.187 | 3D-Vorschau, komprimiert etwa 420 KB | MIT |
| Playwright 1.66 | Browser-Tests, nur Entwicklung | Apache 2.0 |
| ArduinoJson | JSON auf dem Chip | MIT |
| IBM Plex Sans und Mono | Schrift | OFL 1.1 |

## Was der Nutzer tun muss

1. Das Board einmal per USB flashen, wie beim letzten Mal. Danach gehen Updates per WLAN.
2. Das Heimnetz einmal im Browser eintragen.
3. Einem Push zustimmen. Erst dann laufen die automatischen Prüfungen auf GitHub.
