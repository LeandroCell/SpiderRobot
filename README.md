# SpiderRobot

Software für einen vierbeinigen Laufroboter mit Lolin S2 Mini, aufbauend auf
[Sesame Robot](https://github.com/dorianborian/sesame-robot). Ziel: eigene Bewegungen und Gesichter im
Browser gestalten und per WLAN laden. Stand: Der Editor für Bewegungen ist fertig, der für Gesichter folgt.

- Posen mit Reglern stellen, ordnen und als Vorschau am 3D-Roboter ansehen
- dem echten Roboter live zusehen: Der 3D-Roboter folgt seinen Soll-Winkeln
- 19 Vorlagen von Sesame ansehen, kopieren und ändern
- Bewegungen im Browser aufbewahren, als Datei sichern, auf den Roboter laden, abspielen und stoppen

## Loslegen

Voraussetzungen: Node.js 26 und Google Chrome. Für die Firmware unter Windows zusätzlich WSL.

```text
npm ci --ignore-scripts
npm run dev
```

Der Editor läuft dann unter http://127.0.0.1:8080 mit einem simulierten Roboter. Mit einem echten Roboter:

```text
npm run dev -- --robot http://192.168.4.1
```

## Firmware

1. Werkzeuge einmalig installieren, in Linux oder WSL: `bash tools/firmware-toolchain.sh`
2. Passwörter einmalig erzeugen: `npm run setup`. Sie stehen danach in `firmware/spider-robot/secrets.h`.
3. Bauen: `npm run build:fw`
4. `build/firmware-usb.bin` mit [esptool-js](https://espressif.github.io/esptool-js/) an Adresse `0x0` flashen.

Das ist nur beim ersten Mal nötig. Beide Dateien in `build/` enthalten die Passwörter. Nicht weitergeben.

## Roboter einrichten und aktualisieren

1. Mit dem WLAN `SpiderRobot` verbinden. Das Passwort steht als `AP_PASSWORD` in `secrets.h`.
2. Editor laden: `npm run deploy -- --robot http://192.168.4.1`
3. http://192.168.4.1 öffnen, mit `ROBOT_PASSWORD` anmelden und das Heimnetz eintragen.

Danach ist der Roboter im Heimnetz unter http://spider-robot.local erreichbar. Er leitet auf seine
IP-Adresse um, damit Stopp nicht auf die langsame Namenssuche von Windows wartet:

```text
npm run deploy                   Editor aktualisieren
npm run deploy -- --firmware     Firmware aktualisieren, vorher npm run build:fw
```

Meldet der Roboter „Der Dateispeicher ist nicht lesbar“, starte ihn zuerst neu. Hilft das nicht, richtet dieser Befehl
den Speicher neu ein und lädt den Editor. Eigene Bewegungen auf dem Roboter sind danach gelöscht:

```text
npm run deploy -- --format-storage
```

Startet neue Firmware nicht richtig oder meldet sich niemand bei ihr, kehrt der Roboter nach spätestens
5 Minuten von selbst zur alten zurück. Die Steuerseite von Sesame liegt unter `/classic`.

Der Roboter gehört nur ins eigene Netz. Nie im Router für das Internet freigeben.

## Befehle

| Befehl | Zweck |
|---|---|
| `npm test` | schnelle Tests |
| `npm run test:e2e` | Browser-Tests |
| `npm run test:robot` | Schnittstelle am echten Roboter prüfen, Adresse in `ROBOT_URL` |
| `npm run build:fw` | Firmware bauen |
| `npm run templates` | Vorlagen in `editor/templates.json` neu aus den Sesame-Bewegungen erzeugen |
| `npm run check:robot` | Updates, Rückkehr zur alten Firmware, Speichern, Abspielen und Stopp am echten Roboter prüfen |
| `npm run check` | alles zusammen |

## Mehr

[Beschreibung](SPEC.md) · [Plan](tasks/plan.md) · [Aufgaben](tasks/todo.md) · [Entscheidungen](docs/decisions)

Lizenz: Apache 2.0, siehe [LICENSE](LICENSE) und [NOTICE](NOTICE).
