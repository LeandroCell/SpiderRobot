# ADR-003: Anmeldung mit Passwort und Token über HTTP

Status: vorgeschlagen · Datum: 2026-12-19

## Ausgangslage

Im Heimnetz sind auch andere Geräte. Sesame nimmt Befehle von jedem an. Ein Roboter mit Motoren und
Update-Funktion soll das nicht.

## Entscheidung

Ein Passwort, beim Einrichten zufällig erzeugt, liefert ein Token. Der Editor sendet es in einem
eigenen Header und behält es nur bis zum Schließen des Tabs. Der Chip behält Tokens nur im
Arbeitsspeicher, nach 12 Stunden oder einem Neustart sind sie ungültig. Status und Stopp brauchen
keine Anmeldung.

## Alternativen

- **HTTPS:** Browser warnen bei selbst erstellten Zertifikaten, und die Verschlüsselung kostet knappen Speicher.
- **Cookie:** Der Browser sendet es auch bei Anfragen fremder Webseiten mit, das bräuchte weiteren Schutz.
- **Benutzerkonten:** unnötig für zwei Personen.

## Folgen

- Wer im selben WLAN mitliest, kann Passwort und Token sehen. Der Roboter gehört nicht ins Internet.
- Jeder im Netz kann den Roboter anhalten. Das ist gewollt.
