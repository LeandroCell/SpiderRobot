import { createLegImage } from './leg-image.js';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/** Die Bühne mit dem 3D-Roboter. Ohne WebGL zeigt sie das Beinbild von oben und einen Hinweis. */
export function createStage() {
  const canvas = document.querySelector('#stage-canvas');
  const views = document.querySelector('#stage-views');
  const fallback = document.querySelector('#stage-fallback');
  const legImage = fallback.querySelector('#stage-leg-image');
  let scene = null;
  let angles = Array(8).fill(90);
  let highlighted;

  views.addEventListener('click', ({ target }) => {
    if (target.dataset.view) scene?.setView(target.dataset.view);
  });

  function showFallback() {
    canvas.hidden = true;
    views.hidden = true;
    fallback.hidden = false;
    legImage.replaceChildren(createLegImage(angles));
  }

  // Erst nach dem Rest laden: Three.js ist groß, und der Editor soll auch ohne laufen.
  async function load() {
    await document.fonts.load('500 9px "IBM Plex Sans"').catch(() => {}); // für die Beschriftung der Matte
    const { createScene } = await import('./scene.js');
    scene = createScene(canvas, { prefersReducedMotion: () => reducedMotion.matches });
    scene.setAngles(angles);
    scene.highlight(highlighted);
    canvas.dataset.ready = '';
  }
  load().catch((error) => {
    console.warn('3D-Ansicht nicht verfügbar:', error);
    showFallback();
  });

  return {
    setAngles(next) {
      if (next.every((angle, i) => angle === angles[i])) return;
      angles = next;
      scene?.setAngles(angles);
      if (!fallback.hidden) legImage.replaceChildren(createLegImage(angles));
    },
    highlight(legIndex) {
      highlighted = legIndex;
      scene?.highlight(legIndex);
    },
  };
}
