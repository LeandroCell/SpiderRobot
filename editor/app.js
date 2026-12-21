import { createDraft } from './draft.js';
import { createLivePanel, setText } from './live-panel.js';
import { addPose, changePose, createMotion, duplicatePose, movePose, normalizeName, removePose, setAngle } from './motion-edit.js';
import { MAX_POSES } from './motion.js';
import { poseDurations, SERVO_GAP_MS } from './playback.js';
import { createPosePanel } from './pose-panel.js';
import { createPoseStrip } from './pose-strip.js';
import { createPreview } from './preview.js';
import { createRobotClient, InvalidAnswerError, RobotError } from './robot-client.js';
import { createStage } from './stage.js';
import { createWifiPanel } from './wifi-panel.js';

const IDLE_POLL_MS = 500;
const MOVING_POLL_MS = 200; // seltener verpasst man bei schnellen Bewegungen ganze Posen

const element = (id) => document.getElementById(id);
const message = element('message');
const stage = createStage();

// ---------- Entwurf ----------

const draft = createDraft(createMotion('Neue Bewegung'), showDraft);
const strip = createPoseStrip({ onSelect: draft.select, onRemove: () => draft.edit(removePose(draft.motion, draft.selected)) });
const posePanel = createPosePanel({
  onAngle: (servo, angle) => draft.edit(setAngle(draft.motion, draft.selected, servo, angle), { step: `angle ${servo}` }),
  onDuration: (durationMs) => draft.edit(changePose(draft.motion, draft.selected, { durationMs }), { step: 'duration' }),
  onDone: draft.endStep,
  onLeg: stage.highlight,
});
const nameField = element('motion-name');

function showDraft() {
  stopPreview();
  const { motion, selected, pose } = draft;
  const count = motion.poses.length;
  strip.show(motion.poses, selected);
  posePanel.show(pose, selected, count, poseDurations(motion, SERVO_GAP_MS)[selected]);
  if (nameField !== document.activeElement) nameField.value = motion.name;
  element('undo').disabled = !draft.canUndo;
  element('redo').disabled = !draft.canRedo;
  element('add-pose').disabled = element('duplicate-pose').disabled = count >= MAX_POSES;
  element('move-pose-left').disabled = selected === 0;
  element('move-pose-right').disabled = selected === count - 1;
  element('remove-pose').disabled = count === 1;
  element('endless').checked = motion.repeat === 0;
  element('repeat').disabled = motion.repeat === 0;
  if (motion.repeat > 0 && element('repeat').valueAsNumber !== motion.repeat) element('repeat').value = motion.repeat;
  showAngles();
}

/** Ein Knopf, der sich selbst abschaltet, verlöre den Fokus. Dann geht er an die ausgewählte Pose. */
function onClick(id, action) {
  const button = element(id);
  button.addEventListener('click', () => {
    action();
    if (button.disabled) document.querySelector('#strip [aria-selected="true"]').focus();
  });
}

const editPoses = (change, step) => draft.edit(change(draft.motion, draft.selected), { select: draft.selected + step });
onClick('add-pose', () => editPoses(addPose, 1));
onClick('duplicate-pose', () => editPoses(duplicatePose, 1));
onClick('remove-pose', () => editPoses(removePose, 0));
onClick('move-pose-left', () => editPoses((motion, index) => movePose(motion, index, index - 1), -1));
onClick('move-pose-right', () => editPoses((motion, index) => movePose(motion, index, index + 1), 1));
onClick('undo', draft.undo);
onClick('redo', draft.redo);

nameField.addEventListener('input', () => {
  const name = normalizeName(nameField.value);
  if (name && name !== draft.motion.name) draft.edit({ ...draft.motion, name }, { step: 'name' });
});
nameField.addEventListener('change', () => {
  draft.endStep();
  nameField.value = draft.motion.name;
});

element('repeat').addEventListener('input', () => {
  const { validity, valueAsNumber } = element('repeat');
  if (validity.valid) draft.edit({ ...draft.motion, repeat: valueAsNumber }, { step: 'repeat' });
});
element('repeat').addEventListener('change', () => {
  draft.endStep();
  element('repeat').value = draft.motion.repeat;
});
element('endless').addEventListener('change', ({ target }) => {
  draft.edit({ ...draft.motion, repeat: target.checked ? 0 : element('repeat').valueAsNumber });
});

document.addEventListener('keydown', (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || mode !== 'draft') return;
  // In Textfeldern gilt das Rückgängig des Browsers.
  if (event.target.matches('input:not([type="number"], [type="range"])')) return;
  const key = event.key.toLowerCase();
  if (key === 'z' && !event.shiftKey) draft.undo();
  else if (key === 'y' || (key === 'z' && event.shiftKey)) draft.redo();
  else return;
  event.preventDefault();
});

// ---------- Vorschau ----------

const PLAY_ICON = 'M7 4v16l13-8z';
const PAUSE_ICON = 'M6 4h4v16H6zM14 4h4v16h-4z';
let previewedPose = 0;

const preview = createPreview({
  onShow(index, angles) {
    previewedPose = index;
    strip.showPlaying(index);
    stage.setAngles(angles);
  },
  onEnd: () => draft.select(previewedPose),
});

function showPreviewButton() {
  element('preview').ariaLabel = preview.isPlaying ? 'Vorschau anhalten' : 'Vorschau abspielen';
  element('preview-icon').setAttribute('d', preview.isPlaying ? PAUSE_ICON : PLAY_ICON);
}

/** Beendet nur das Abspielen. Welche Pose danach zu sehen ist, entscheidet der Aufrufer. */
function stopPreview() {
  preview.stop();
  strip.showPlaying(undefined);
  showPreviewButton();
}

element('preview').addEventListener('click', () => {
  if (preview.isPlaying) {
    draft.select(previewedPose); // so passen Bild und Regler zusammen
  } else {
    previewedPose = 0;
    preview.play(draft.motion, draft.pose.angles);
    showPreviewButton();
  }
});

// ---------- Ansicht: Entwurf oder Roboter live ----------

let mode = 'draft';
let robotAngles = null; // zuletzt gemeldet, unbekannte als 90

function showAngles() {
  if (mode === 'draft') stage.setAngles(draft.pose.angles);
  else if (robotAngles) stage.setAngles(robotAngles);
}

function setMode(next) {
  if (preview.isPlaying) draft.select(previewedPose);
  mode = next;
  document.querySelector('main').dataset.mode = mode;
  for (const button of element('stage-mode').children) button.setAttribute('aria-pressed', button.dataset.mode === mode);
  showAngles();
}

for (const button of element('stage-mode').children) button.addEventListener('click', () => setMode(button.dataset.mode));

// ---------- Roboter ----------

const robot = createRobotClient({ fetch: window.fetch.bind(window), storage: window.localStorage });
const livePanel = createLivePanel();
const connection = element('connection');
const loginForm = element('login');
const logoutButton = element('logout');
const robotPanel = element('robot-panel');
const robotToggle = element('robot-toggle');
const wifiPanel = createWifiPanel({ robot, showError });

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

async function poll() {
  let interval = IDLE_POLL_MS;
  try {
    const { firmwareVersion, currentCommand, currentMotion, angles } = await robot.getStatus();
    const movement = currentCommand || currentMotion;
    if (movement) interval = MOVING_POLL_MS;
    setText(element('firmware-version'), firmwareVersion);
    livePanel.show(movement || 'keine', angles);
    element('live-moving').hidden = !movement;
    robotAngles = angles.map((angle) => angle ?? 90);
    if (mode === 'live') showAngles();
    showConnection('connected', 'Verbunden');
  } catch (error) {
    setText(element('firmware-version'), '–');
    livePanel.clear();
    element('live-moving').hidden = true;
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

element('stop').addEventListener('click', async () => {
  if (preview.isPlaying) draft.select(previewedPose);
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

showDraft();
livePanel.clear();
poll();
if (robot.isLoggedIn) showWorkspace();
else showLogin();
