import { createRobotClient, InvalidAnswerError, SERVO_NAMES } from './robot-client.js';

const POLL_INTERVAL_MS = 1000;

const robot = createRobotClient({ fetch: window.fetch.bind(window) });
const connection = document.querySelector('#connection');

const angleCells = SERVO_NAMES.map((name) => {
  const row = document.querySelector('#angles').insertRow();
  const header = document.createElement('th');
  header.scope = 'row';
  header.textContent = name;
  row.append(header);
  return row.insertCell();
});

// Nur bei Änderung schreiben, sonst liest ein Screenreader den Status jede Sekunde vor.
function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function showConnection(state, text) {
  connection.dataset.state = state;
  setText(connection, text);
}

function showValues({ firmwareVersion, currentCommand, angles }) {
  setText(document.querySelector('#firmware-version'), firmwareVersion);
  setText(document.querySelector('#current-command'), currentCommand);
  angles.forEach((angle, index) => setText(angleCells[index], angle === null ? '–' : `${angle}°`));
}

function clearValues() {
  showValues({ firmwareVersion: '–', currentCommand: '–', angles: SERVO_NAMES.map(() => null) });
}

async function poll() {
  try {
    const status = await robot.getStatus();
    showValues({ ...status, currentCommand: status.currentCommand || 'keine' });
    showConnection('connected', 'Verbunden');
  } catch (error) {
    clearValues();
    showConnection('lost', error instanceof InvalidAnswerError
      ? 'Der Roboter antwortet unerwartet. Passt die Firmware-Version?'
      : 'Keine Verbindung zum Roboter, neuer Versuch läuft');
  }
  setTimeout(poll, POLL_INTERVAL_MS);
}

clearValues();
poll();
