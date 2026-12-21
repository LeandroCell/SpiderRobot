import { createRobotClient, InvalidAnswerError, RobotError, SERVO_NAMES } from './robot-client.js';
import { LEGS } from './robot-pose.js';
import { createStage } from './stage.js';
import { createWifiPanel } from './wifi-panel.js';

const IDLE_POLL_MS = 500;
const MOVING_POLL_MS = 200; // seltener verpasst man bei schnellen Bewegungen ganze Posen

const robot = createRobotClient({ fetch: window.fetch.bind(window), storage: window.localStorage });
const connection = document.querySelector('#connection');
const message = document.querySelector('#message');
const loginForm = document.querySelector('#login');
const logoutButton = document.querySelector('#logout');
const robotPanel = document.querySelector('#robot-panel');
const robotToggle = document.querySelector('#robot-toggle');
const wifiPanel = createWifiPanel({ robot, showError });
const stage = createStage();

const angleCells = [];
for (const { name, hip, knee } of LEGS) {
  const row = document.querySelector('#angles').insertRow();
  const header = document.createElement('th');
  header.scope = 'row';
  header.textContent = name;
  row.append(header);
  angleCells[hip] = row.insertCell();
  angleCells[knee] = row.insertCell();
}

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

function toggleRobotPanel(isOpen) {
  robotPanel.hidden = !isOpen;
  robotToggle.setAttribute('aria-expanded', isOpen);
  if (isOpen && !loginForm.hidden) loginForm.elements.password.focus();
}

function showLogin() {
  wifiPanel.close();
  loginForm.hidden = false;
  logoutButton.hidden = true;
}

function showWorkspace() {
  loginForm.hidden = true;
  logoutButton.hidden = false;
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
  let interval = IDLE_POLL_MS;
  try {
    const status = await robot.getStatus();
    const movement = status.currentCommand || status.currentMotion;
    if (movement) interval = MOVING_POLL_MS;
    showValues({ ...status, currentCommand: movement || 'keine' });
    stage.setAngles(status.angles.map((angle) => angle ?? 90));
    document.querySelector('#live-note').hidden = !status.angles.includes(null);
    showConnection('connected', 'Verbunden');
  } catch (error) {
    clearValues();
    showConnection('lost', error instanceof InvalidAnswerError
      ? 'Der Roboter antwortet unerwartet. Passt die Firmware-Version?'
      : 'Keine Verbindung zum Roboter, neuer Versuch läuft');
  }
  setTimeout(poll, interval);
}

robotToggle.addEventListener('click', () => toggleRobotPanel(robotPanel.hidden));
robotPanel.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  toggleRobotPanel(false);
  robotToggle.focus();
});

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
    robotPanel.focus(); // das Formular mit dem Fokus ist jetzt weg
  } catch (error) {
    showError(error);
    password.focus();
  }
  password.value = '';
});

logoutButton.addEventListener('click', async () => {
  try {
    await robot.logout();
    message.textContent = 'Abgemeldet';
  } catch (error) {
    message.textContent = error instanceof RobotError ? error.message : 'Auf diesem Gerät abgemeldet, der Roboter war nicht erreichbar.';
  }
  showLogin();
});

clearValues();
poll();
if (robot.isLoggedIn) showWorkspace();
else showLogin();
