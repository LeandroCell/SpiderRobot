import { createLegImage } from './leg-image.js';

/** Die Posenleiste. Pfeiltasten wechseln die Pose, Entf löscht sie. */
export function createPoseStrip({ onSelect, onRemove }) {
  const strip = document.querySelector('#strip');
  const frames = []; // { element, image, duration, pose }

  function createFrame() {
    const element = document.createElement('div');
    element.role = 'option';
    const number = document.createElement('span');
    number.className = 'number';
    number.textContent = frames.length + 1;
    const image = document.createElement('div');
    const duration = document.createElement('span');
    duration.className = 'number secondary';
    element.append(number, image, duration);
    return { element, image, duration, pose: null };
  }

  function showPose(frame, pose, index) {
    if (frame.pose === pose) return;
    frame.pose = pose;
    frame.image.replaceChildren(createLegImage(pose.angles));
    frame.duration.textContent = `${pose.durationMs} ms`;
    frame.element.ariaLabel = `Pose ${index + 1}, ${pose.durationMs} ms`;
  }

  function scrollTo({ element }) {
    const { left, right } = element.getBoundingClientRect();
    const visible = strip.getBoundingClientRect();
    if (left < visible.left) strip.scrollLeft += left - visible.left - 16;
    else if (right > visible.right) strip.scrollLeft += right - visible.right + 16;
  }

  strip.addEventListener('click', ({ target }) => {
    const index = frames.findIndex(({ element }) => element.contains(target));
    if (index >= 0) onSelect(index);
  });

  strip.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    const index = frames.findIndex(({ element }) => element === document.activeElement);
    const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: frames.length - 1 }[event.key];
    if (next !== undefined) onSelect(Math.max(0, Math.min(next, frames.length - 1)));
    else if (event.key === 'Delete') onRemove();
    else return;
    event.preventDefault();
    strip.querySelector('[aria-selected="true"]').focus();
  });

  return {
    show(poses, selected) {
      while (frames.length > poses.length) frames.pop().element.remove();
      while (frames.length < poses.length) {
        const frame = createFrame();
        frames.push(frame);
        strip.append(frame.element);
      }
      poses.forEach((pose, index) => {
        showPose(frames[index], pose, index);
        frames[index].element.ariaSelected = index === selected;
        frames[index].element.tabIndex = index === selected ? 0 : -1;
      });
      scrollTo(frames[selected]);
    },
    /** Markiert die laufende Pose, ohne Nummer keine. */
    showPlaying(index) {
      frames.forEach(({ element }, i) => element.toggleAttribute('data-playing', i === index));
      if (frames[index]) scrollTo(frames[index]);
    },
  };
}
