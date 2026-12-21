# ADR-003: Anmeldung mit Passwort und Token über HTTP

Status: angenommen · Datum: 2026-12-19 · geändert: 2026-12-21

## Ausgangslage

Im Heimnetz sind auch andere Geräte. Sesame nimmt Befehle von jedem an. Ein Roboter mit Motoren und
Update-Funktion soll das nicht.

## Entscheidung

Ein Passwort, beim Einrichten zufällig erzeugt, liefert ein Token. Der Editor sendet es in einem
eigenen Header und behält es im Browser, bis man sich abmeldet. Der Chip merkt sich bis zu acht Anmeldungen
auch über einen Neustart. Sie enden nach 30 Tagen ohne Neustart, beim Abmelden, wenn ein neues Gerät die älteste
verdrängt oder wenn sich das Passwort ändert. Status und Stopp brauchen keine Anmeldung.

**Änderung:** Zuerst galt eine Anmeldung nur für einen Tab und höchstens 12 Stunden. Weil der Roboter bei jedem
Einschalten neu startet, musste man sich damit ständig neu anmelden.

## Alternativen

- **HTTPS:** Browser warnen bei selbst erstellten Zertifikaten, und die Verschlüsselung kostet knappen Speicher.
- **Cookie:** Der Browser sendet es auch bei Anfragen fremder Webseiten mit, das bräuchte weiteren Schutz.
- **Benutzerkonten:** unnötig für zwei Personen.

## Folgen

- Ein mitgelesenes oder auf einem fremden Gerät vergessenes Token gilt lange. Der Chip kennt die Uhrzeit nicht,
  deshalb beginnen die 30 Tage nach jedem Neustart von vorn. Abhilfe: abmelden oder das Passwort ändern.
- Wer den Chip in der Hand hat, kann Tokens auslesen, wie bisher schon das Passwort.
- Wer im selben WLAN mitliest, kann Passwort und Token sehen. Der Roboter gehört nicht ins Internet.
- Jeder im Netz kann den Roboter anhalten. Das ist gewollt.
