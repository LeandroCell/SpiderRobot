# SpiderRobot

Software für einen vierbeinigen Laufroboter mit Lolin S2 Mini, aufbauend auf
[Sesame Robot](https://github.com/dorianborian/sesame-robot). Ziel: eigene Bewegungen und Gesichter im
Browser gestalten und per WLAN laden. Stand: Das Gerüst steht, der Editor folgt.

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

`build/firmware-usb.bin` enthält die Passwörter. Nicht weitergeben.

## Befehle

| Befehl | Zweck |
|---|---|
| `npm test` | schnelle Tests |
| `npm run test:e2e` | Browser-Tests |
| `npm run build:fw` | Firmware bauen |
| `npm run check` | alles zusammen |

## Mehr

[Beschreibung](SPEC.md) · [Plan](tasks/plan.md) · [Aufgaben](tasks/todo.md) · [Entscheidungen](docs/decisions)

Lizenz: Apache 2.0, siehe [LICENSE](LICENSE) und [NOTICE](NOTICE).
