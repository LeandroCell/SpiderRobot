import { createDraft } from './draft.js';
import { addPose, changePose, createMotion, duplicatePose, movePose, normalizeName, removePose, setAngle } from './motion-edit.js';
import { MAX_POSES } from './motion.js';
import { poseDurations, SERVO_GAP_MS } from './playback.js';
import { createPosePanel } from './pose-panel.js';
import { createPoseStrip } from './pose-strip.js';
import { createPreview } from './preview.js';

const PLAY_ICON = 'M7 4v16l13-8z';
const PAUSE_ICON = 'M6 4h4v16H6zM14 4h4v16h-4z';

const element = (id) => document.getElementById(id);

/**
 * Die geöffnete Bewegung: Name, Posenleiste, Regler, Verlauf und Vorschau.
 * onAngles(winkel) sagt, was der 3D-Roboter zeigen soll, onLeg(nummer) welches Bein er hervorhebt.
 * onEdit(motion) meldet jede Änderung durch den Nutzer.
 */
export function createDraftView({ onAngles, onLeg, onEdit }) {
  const nameField = element('motion-name');
  const repeatField = element('repeat');
  const endlessField = element('endless');
  let isReadOnly = false;
  let reported = null; // zuletzt an onEdit gemeldet oder von außen geöffnet
  let previewedPose = 0;

  const draft = createDraft(createMotion('Neue Bewegung'), show);
  const edit = (motion, options) => { if (!isReadOnly) draft.edit(motion, options); };
  const strip = createPoseStrip({ onSelect: draft.select, onRemove: () => edit(removePose(draft.motion, draft.selected)) });
  const posePanel = createPosePanel({
    onAngle: (servo, angle) => edit(setAngle(draft.motion, draft.selected, servo, angle), { step: `angle ${servo}` }),
    onDuration: (durationMs) => edit(changePose(draft.motion, draft.selected, { durationMs }), { step: 'duration' }),
    onDone: draft.endStep,
    onLeg,
  });
  const preview = createPreview({
    onShow(index, angles) {
      previewedPose = index;
      strip.showPlaying(index);
      onAngles(angles);
    },
    onEnd: () => draft.select(previewedPose),
  });

  function showPreviewButton() {
    element('preview').ariaLabel = preview.isPlaying ? 'Vorschau anhalten' : 'Vorschau abspielen';
    element('preview-icon').setAttribute('d', preview.isPlaying ? PAUSE_ICON : PLAY_ICON);
  }

  function show() {
    preview.stop();
    strip.showPlaying(undefined);
    showPreviewButton();

    const { motion, selected, pose } = draft;
    const count = motion.poses.length;
    strip.show(motion.poses, selected);
    posePanel.show(pose, selected, count, poseDurations(motion, SERVO_GAP_MS)[selected], isReadOnly);
    if (nameField !== document.activeElement) nameField.value = motion.name;
    nameField.disabled = isReadOnly;
    endlessField.checked = motion.repeat === 0;
    endlessField.disabled = isReadOnly;
    repeatField.disabled = isReadOnly || motion.repeat === 0;
    if (motion.repeat > 0 && repeatField.valueAsNumber !== motion.repeat) repeatField.value = motion.repeat;
    element('undo').disabled = !draft.canUndo;
    element('redo').disabled = !draft.canRedo;
    element('add-pose').disabled = element('duplicate-pose').disabled = isReadOnly || count >= MAX_POSES;
    element('move-pose-left').disabled = isReadOnly || selected === 0;
    element('move-pose-right').disabled = isReadOnly || selected === count - 1;
    element('remove-pose').disabled = isReadOnly || count === 1;
    onAngles(pose.angles);

    if (motion !== reported) {
      reported = motion;
      onEdit(motion);
    }
  }

  /** Ein Knopf, der sich selbst abschaltet, verlöre den Fokus. Dann geht er an die ausgewählte Pose. */
  function onClick(id, action) {
    const button = element(id);
    button.addEventListener('click', () => {
      action();
      if (button.disabled) document.querySelector('#strip [aria-selected="true"]').focus();
    });
  }

  const editPoses = (change, step) => edit(change(draft.motion, draft.selected), { select: draft.selected + step });
  onClick('add-pose', () => editPoses(addPose, 1));
  onClick('duplicate-pose', () => editPoses(duplicatePose, 1));
  onClick('remove-pose', () => editPoses(removePose, 0));
  onClick('move-pose-left', () => editPoses((motion, index) => movePose(motion, index, index - 1), -1));
  onClick('move-pose-right', () => editPoses((motion, index) => movePose(motion, index, index + 1), 1));
  onClick('undo', draft.undo);
  onClick('redo', draft.redo);

  nameField.addEventListener('input', () => {
    const name = normalizeName(nameField.value);
    if (name && name !== draft.motion.name) edit({ ...draft.motion, name }, { step: 'name' });
  });
  nameField.addEventListener('change', () => {
    draft.endStep();
    nameField.value = draft.motion.name;
  });

  repeatField.addEventListener('input', () => {
    if (repeatField.validity.valid) edit({ ...draft.motion, repeat: repeatField.valueAsNumber }, { step: 'repeat' });
  });
  repeatField.addEventListener('change', () => {
    draft.endStep();
    repeatField.value = draft.motion.repeat;
  });
  endlessField.addEventListener('change', () => {
    edit({ ...draft.motion, repeat: endlessField.checked ? 0 : repeatField.valueAsNumber || 1 });
  });

  document.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || element('strip').offsetParent === null) return;
    // In Textfeldern gilt das Rückgängig des Browsers.
    if (event.target.matches('input:not([type="number"], [type="range"], [type="checkbox"])')) return;
    const key = event.key.toLowerCase();
    if (key === 'z' && !event.shiftKey) draft.undo();
    else if (key === 'y' || (key === 'z' && event.shiftKey)) draft.redo();
    else return;
    event.preventDefault();
  });

  /** Danach ist die Pose ausgewählt, bei der die Vorschau stand. So passen Bild und Regler zusammen. */
  function stopPreview() {
    if (preview.isPlaying) draft.select(previewedPose);
  }

  element('preview').addEventListener('click', () => {
    if (preview.isPlaying) return stopPreview();
    previewedPose = 0;
    preview.play(draft.motion, draft.pose.angles);
    showPreviewButton();
  });

  return {
    get motion() { return draft.motion; },
    get pose() { return draft.pose; },
    stopPreview,
    /** Zeigt eine andere Bewegung, mit neuem Verlauf. */
    open(motion, options) {
      isReadOnly = options.isReadOnly;
      reported = motion;
      nameField.blur(); // sonst bliebe dort der alte Name stehen
      draft.open(motion);
    },
    /** Übernimmt eine Fassung aus einem anderen Tab. Sie lässt sich zurücknehmen. */
    replace(motion) {
      reported = motion;
      draft.edit(motion);
    },
  };
}
