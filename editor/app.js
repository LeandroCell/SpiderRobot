import { createRobotClient, SERVO_NAMES } from './robot-client.js';

const POLL_INTERVAL_MS = 1000;

const robot = createRobotClient({ fetch: window.fetch.bind(window) });
const connection = document.querySelector('#connection');

const angleCells = SERVO_NAMES.map((name) => {
  const row = document.querySelector('#angles').insertRow();
  const header = document.createElement('th');
  header.scope = 'row';
  header.textContent = name;
  row.append(header);
  const cell = row.insertCell();
  cell.textContent = '–';
  return cell;
});

// Nur bei Änderung schreiben, sonst liest ein Screenreader den Status jede Sekunde vor.
function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function showStatus(status) {
  setText(connection, 'Verbunden');
  connection.dataset.state = 'connected';
  setText(document.querySelector('#firmware-version'), status.firmwareVersion);
  setText(document.querySelector('#current-command'), status.currentCommand || 'keine');
  status.angles.forEach((angle, index) => setText(angleCells[index], angle === null ? '–' : `${angle}°`));
}

async function poll() {
  try {
    showStatus(await robot.getStatus());
  } catch {
    setText(connection, 'Keine Verbindung zum Roboter, neuer Versuch läuft');
    connection.dataset.state = 'lost';
  }
  setTimeout(poll, POLL_INTERVAL_MS);
}

poll();
