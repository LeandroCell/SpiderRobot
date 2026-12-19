# ADR-002: Der Editor liegt auf dem Chip, ohne Übersetzungsschritt

Status: vorgeschlagen · Datum: 2026-12-19

## Ausgangslage

Laptop und Handy sollen den Editor ohne Installation öffnen. Die Firmware hat nur noch 178 KB frei,
der Dateispeicher etwa 1,4 MB. Windows Smart App Control blockiert auf dem Entwicklungsrechner
unsignierte Programme.

## Entscheidung

Der Editor besteht aus JavaScript-Modulen, die unverändert im Browser laufen. Er liegt komprimiert im
Dateispeicher und wird Datei für Datei per WLAN aktualisiert. Three.js liegt als Datei daneben.

## Alternativen

- **Vite oder ein anderer Bundler:** kleinere Dateien, aber zusätzliche, teils unsignierte Programme.
- **Öffentlich gehostete Webseite:** Browser verbieten HTTPS-Seiten in der Regel den Zugriff auf einen
  HTTP-Roboter. Zusätzlich müssten Impressum und Datenschutzerklärung geprüft werden.
- **Ganzes Speicherabbild ersetzen:** einfacher, würde aber eigene Bewegungen und Gesichter löschen.

## Folgen

- Keine TypeScript-Prüfung. Tests und Prüfungen an den Grenzen müssen Fehler finden.
- Die alte Sesame-Steuerseite bleibt in der Firmware und dient als Ersatz, falls Editor-Dateien fehlen.
