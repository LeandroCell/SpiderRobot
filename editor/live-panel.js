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

  function show(movementName, angles) {
    setText(movement, movementName);
    angles.forEach((angle, servo) => setText(cells[servo], angle === null ? '–' : `${angle}°`));
  }

  return {
    show(movementName, angles) {
      show(movementName, angles);
      note.hidden = !angles.includes(null);
    },
    clear() {
      show('–', SERVO_NAMES.map(() => null));
      note.hidden = true;
    },
  };
}
