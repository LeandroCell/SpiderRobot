import { createRobotClient, InvalidAnswerError, RobotError, SERVO_NAMES } from './robot-client.js';
import { createWifiPanel } from './wifi-panel.js';

const POLL_INTERVAL_MS = 1000;

const robot = createRobotClient({ fetch: window.fetch.bind(window), storage: window.sessionStorage });
const connection = document.querySelector('#connection');
const message = document.querySelector('#message');
const loginForm = document.querySelector('#login');
const wifiPanel = createWifiPanel({ robot, showError });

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

function showError(error) {
  message.textContent = error instanceof RobotError ? error.message : 'Keine Verbindung zum Roboter. Versuche es noch einmal.';
  if (error.code === 'UNAUTHORIZED') showLogin();
}

function showLogin() {
  wifiPanel.close();
  loginForm.hidden = false;
}

function showWorkspace() {
  loginForm.hidden = true;
  wifiPanel.open();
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

document.querySelector('#stop').addEventListener('click', async () => {
  try {
    await robot.stop();
    message.textContent = 'Angehalten';
  } catch {
    message.textContent = 'Stopp kam nicht an. Drücke noch einmal oder trenne den Strom.';
  }
});

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const { password } = loginForm.elements;
  try {
    await robot.login(password.value);
    message.textContent = '';
    showWorkspace();
  } catch (error) {
    showError(error);
    password.focus();
  }
  password.value = '';
});

clearValues();
poll();
if (robot.isLoggedIn) showWorkspace();
else showLogin();
