import { robotPose } from './robot-pose.js';

const SVG = 'http://www.w3.org/2000/svg';

function shape(name, attributes) {
  const element = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

/**
 * Kleines Bild der Beine von oben, vorn ist oben. Ein Fuß am Boden ist ausgefüllt, ein angehobener hohl.
 * Die Farben stehen in style.css unter .leg-image.
 */
export function createLegImage(angles) {
  const image = shape('svg', { viewBox: '-104 -104 208 208', class: 'leg-image', 'aria-hidden': 'true' });
  image.append(shape('path', { class: 'body', d: 'M-20 -32 L0 -42 L20 -32 V32 H-20 Z' }));
  for (const { hip, knee, foot, onGround } of robotPose(angles).legs) {
    const points = [hip, knee, foot].map(({ right, front }) => `${right.toFixed(1)},${(-front).toFixed(1)}`).join(' ');
    image.append(shape('polyline', { points }));
    image.append(shape('circle', { cx: foot.right.toFixed(1), cy: (-foot.front).toFixed(1), r: 9, class: onGround ? 'foot' : 'foot raised' }));
  }
  return image;
}
