import { createDraftView } from './draft-view.js';
import { createLibraryPanel } from './library-panel.js';
import { createLibrary, uniqueName } from './library.js';
import { createLivePanel, setText } from './live-panel.js';
import { createMotion } from './motion-edit.js';
import { MotionFormatError, parseMotion } from './motion.js';
import { createNotice } from './notice.js';
import { createRobotClient, InvalidAnswerError } from './robot-client.js';
import { createRobotLibrary } from './robot-library.js';
import { createRobotMotions } from './robot-motions.js';
import { createRobotPanel } from './robot-panel.js';
import { createStage } from './stage.js';

const IDLE_POLL_MS = 500;
const MOVING_POLL_MS = 200; // seltener verpasst man bei schnellen Bewegungen ganze Posen
const LAST_OPEN_KEY = 'openMotion';

const element = (id) => document.getElementById(id);
const main = document.querySelector('main');
const notify = createNotice();
const stage = createStage();

// ---------- Ansicht: Entwurf oder Roboter live ----------

let mode = 'draft';
const shownAngles = { draft: null, live: null };

function showAngles(source, angles) {
  shownAngles[source] = angles;
  if (mode === source) stage.setAngles(angles);
}

function setMode(next) {
  draftView.stopPreview();
  mode = next;
  main.dataset.mode = mode;
  for (const button of element('stage-mode').children) button.setAttribute('aria-pressed', button.dataset.mode === mode);
  if (shownAngles[mode]) stage.setAngles(shownAngles[mode]);
}

for (const button of element('stage-mode').children) button.addEventListener('click', () => setMode(button.dataset.mode));

const draftView = createDraftView({
  onAngles: (angles) => showAngles('draft', angles),
  onLeg: stage.highlight,
  onEdit: saveOpenMotion,
});

// ---------- Bibliothek ----------

const library = createLibrary(window.localStorage);
const libraryPanel = createLibraryPanel({
  onOpenOwn: openOwn,
  onRemoveOwn: removeOwn,
  onOpenTemplate: openTemplate,
  onOpenRobot: (id) => robotMotions.open(id),
  onPlayRobot: (id) => robotMotions.play(id),
  onRemoveRobot: (entry) => robotMotions.remove(entry),
});
let templates = [];
let open = { id: null, templateId: null };
let isSaved = true;

function showLibrary() {
  libraryPanel.showOwn(library.list(), open.id);
  libraryPanel.showTemplates(templates.map(({ id, motion }) => ({ id, name: motion.name })), open.templateId);
}

function show(motion, next) {
  open = { id: null, templateId: null, ...next };
  isSaved = true;
  main.dataset.kind = open.id ? 'own' : 'template';
  draftView.open(motion, { isReadOnly: !open.id });
  setMode('draft');
  showLibrary();
  window.scrollTo(0, 0); // auf dem Handy steht die Bibliothek unter dem Editor
  try {
    window.localStorage.setItem(LAST_OPEN_KEY, open.id ?? '');
  } catch { /* Dann erscheint beim nächsten Mal eben eine andere Bewegung. */ }
}

/** Öffnet eine andere Bewegung. Was sich nicht speichern ließ, geht dabei nur mit Zustimmung verloren. */
function leave(action) {
  if (isSaved) return action();
  notify('Die letzten Änderungen sind nicht gespeichert und gehen dabei verloren.', { actions: [{ label: 'Trotzdem öffnen', action }] });
}

function openOwn(id) {
  leave(() => show(library.get(id), { id }));
}

function openTemplate(id) {
  leave(() => show(templates.find((template) => template.id === id).motion, { templateId: id }));
}

/** Legt eine Bewegung neu in der Bibliothek an und öffnet sie. */
function addMotion(motion) {
  leave(() => {
    let id;
    try {
      id = library.add(motion);
    } catch {
      return notify('Dieser Browser kann keine weitere Bewegung speichern. Lösche eine, die du nicht mehr brauchst.');
    }
    show(motion, { id });
  });
}

const takenNames = () => library.list().map(({ name }) => name);

function saveOpenMotion(motion) {
  try {
    library.save(open.id, motion);
    isSaved = true;
  } catch {
    if (isSaved) notify('Dieser Browser kann die Änderungen nicht speichern. Sichere die Bewegung als Datei, bevor du die Seite schließt.');
    isSaved = false;
  }
  showLibrary();
}

function openAny() {
  const [first] = library.list().filter(({ name }) => name !== null);
  if (first) show(library.get(first.id), { id: first.id });
  else show(templates.find(({ id }) => id === 'wave').motion, { templateId: 'wave' });
}

function removeOwn(id) {
  const name = library.get(id)?.name ?? id;
  const restore = library.remove(id);
  const undo = () => {
    restore();
    if (library.get(id)) leave(() => show(library.get(id), { id }));
    else showLibrary();
  };
  notify(`„${name}“ gelöscht`, { actions: [{ label: 'Rückgängig', action: undo }] });
  if (id === open.id) openAny();
  else showLibrary();
}

function downloadMotion() {
  const { motion } = draftView;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(motion)], { type: 'application/json' }));
  link.download = `${motion.name.replace(/[\\/:*?"<>|]/g, '-')}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

async function loadFile(file) {
  try {
    addMotion(parseMotion(new Uint8Array(await file.arrayBuffer())));
  } catch (error) {
    notify(`„${file.name}“ lässt sich nicht laden. ${error instanceof MotionFormatError ? error.message : 'Die Datei ist nicht lesbar'}.`);
  }
}

element('new-motion').addEventListener('click', () => addMotion(createMotion(uniqueName('Neue Bewegung', takenNames()))));
function copyMotion() {
  const { motion } = draftView;
  addMotion({ ...motion, name: uniqueName(motion.name, takenNames()) });
}

element('copy-motion').addEventListener('click', copyMotion);
element('download-motion').addEventListener('click', downloadMotion);
element('load-file').addEventListener('click', () => element('file').click());
element('file').addEventListener('change', async ({ target }) => {
  const [file] = target.files;
  if (file) await loadFile(file);
  target.value = ''; // sonst meldet der Browser dieselbe Datei beim nächsten Mal nicht
});

window.addEventListener('beforeunload', (event) => {
  if (!isSaved) event.preventDefault();
});

// Ein anderer Tab hat etwas geändert. Ohne das würde der nächste Klick hier die neuere Fassung überschreiben.
window.addEventListener('storage', (event) => {
  const id = library.changedId(event);
  if (!id) return;
  const motion = library.get(id);
  if (id === open.id && motion) draftView.replace(motion);
  showLibrary();
});

// ---------- Roboter ----------

const robot = createRobotClient({ fetch: window.fetch.bind(window), storage: window.localStorage });
const livePanel = createLivePanel();
const robotPanel = createRobotPanel({
  robot,
  notify,
  onLoginChange: () => robotMotions.loginChanged(),
  onClose: () => robotMotions.cancelWaiting(),
});
const robotMotions = createRobotMotions({
  robot,
  robotLibrary: createRobotLibrary({ robot, library }),
  notify,
  robotPanel,
  showList: libraryPanel.showRobot,
  onPlaying: () => setMode('live'),
  onDownloaded: (id) => leave(() => show(library.get(id), { id })),
  onConflict: (id, replace, uploadCopy) => notify(`Auf dem Roboter liegt eine andere Fassung von „${library.get(id).name}“.`, {
    actions: [
      { label: 'Ersetzen', action: replace },
      { label: 'Als Kopie laden', action: () => { copyMotion(); uploadCopy(open.id); } },
    ],
  }),
});
const connection = element('connection');
let lastMovement = ''; // Name der zuletzt gemeldeten Bewegung

/** Was der Roboter gerade tut, so benannt wie im Editor. Leer, wenn er steht. */
function nameMovement({ currentCommand, currentMotion }) {
  if (currentCommand) return templates.find(({ id }) => id === currentCommand)?.motion.name ?? currentCommand;
  return currentMotion && (robotMotions.getName(currentMotion) ?? library.get(currentMotion)?.name ?? currentMotion);
}

element('play-on-robot').addEventListener('click', () => {
  if (open.id) robotMotions.uploadAndPlay(open.id);
  else robotMotions.playCommand(open.templateId);
});
element('load-on-robot').addEventListener('click', () => robotMotions.load(open.id));

function showConnection(state, text) {
  connection.dataset.state = state;
  setText(connection, text);
}

async function poll() {
  let interval = IDLE_POLL_MS;
  try {
    const status = await robot.getStatus();
    const { firmwareVersion, angles } = status;
    lastMovement = nameMovement(status);
    if (lastMovement) interval = MOVING_POLL_MS;
    if (connection.dataset.state === 'lost') robotMotions.refresh();
    setText(element('firmware-version'), firmwareVersion);
    livePanel.show(lastMovement || 'keine', angles);
    element('live-moving').hidden = !lastMovement;
    showAngles('live', angles.map((angle) => angle ?? 90));
    showConnection('connected', 'Verbunden');
  } catch (error) {
    setText(element('firmware-version'), '–');
    livePanel.clear();
    element('live-moving').hidden = true;
    showConnection('lost', error instanceof InvalidAnswerError
      ? 'Der Roboter antwortet unerwartet. Passt die Firmware-Version?'
      : `Keine Verbindung zum Roboter, neuer Versuch läuft.${lastMovement && ` „${lastMovement}“ läuft dort vielleicht weiter.`}`);
  }
  setTimeout(poll, interval);
}

element('stop').addEventListener('click', async () => {
  draftView.stopPreview();
  robotMotions.cancelStart();
  try {
    await robot.stop();
    notify('Angehalten', { isBrief: true });
  } catch {
    notify('Stopp kam nicht an. Drücke noch einmal oder trenne den Strom.');
  }
});

// ---------- Start ----------

livePanel.clear();
poll();
robotPanel.showLoginState();

try {
  templates = await (await fetch('templates.json')).json();
} catch {
  notify('Die Vorlagen ließen sich nicht laden. Eigene Bewegungen funktionieren trotzdem.');
}
const lastId = window.localStorage.getItem(LAST_OPEN_KEY);
if (lastId && library.get(lastId)) show(library.get(lastId), { id: lastId });
else if (templates.length > 0 || takenNames().length > 0) openAny();
else addMotion(createMotion('Neue Bewegung'));
