import { SERVO_NAMES } from './robot-client.js';
import { LEGS } from './robot-pose.js';

// Nur bei Änderung schreiben, sonst liest ein Screenreader den Status jede Sekunde vor.
export function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

/** Der Bereich „Roboter jetzt“ mit den gemeldeten Soll-Winkeln. */
export function createLivePanel() {
  const movement = document.querySelector('#current-command');
  const note = document.querySelector('#live-note');
  const cells = [];
  for (const { name, hip, knee } of LEGS) {
    const row = document.querySelector('#angles').insertRow();
    const header = document.createElement('th');
    header.scope = 'row';
    header.textContent = name;
    row.append(header);
    cells[hip] = row.insertCell();
    cells[knee] = row.insertCell();
  }

  function showValues(movementName, angles) {
    setText(movement, movementName);
    angles.forEach((angle, servo) => setText(cells[servo], angle === null ? '–' : `${angle}°`));
  }

  return {
    show(movementName, angles) {
      showValues(movementName, angles);
      setText(note, angles.includes(null)
        ? 'Der Roboter hat seit dem Einschalten noch nicht alle Beine bewegt. Unbekannte Winkel zeigt das Bild als 90°.' : '');
    },
    /** Ohne Verbindung sind keine Winkel bekannt. */
    clear() {
      showValues('–', SERVO_NAMES.map(() => null));
      setText(note, 'Keine Verbindung. Das Bild zeigt die letzte bekannte Stellung.');
    },
  };
}
