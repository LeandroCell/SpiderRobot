import {
  BoxGeometry, CanvasTexture, DirectionalLight, HemisphereLight, MathUtils, Mesh, MeshStandardMaterial, PerspectiveCamera,
  PCFShadowMap, Scene, SRGBColorSpace, WebGLRenderer,
} from './three.module.js';
import { createRobotModel } from './robot-model.js';

const SERVO_DEGREES_PER_MS = 0.6; // Ein MG90 braucht für 60 Grad etwa 100 ms.
const MAT_MM = 240;
const VISIBLE_RADIUS_MM = 118;
const LOOK_AT_MM = 8; // Höhe über der Matte
const DEGREES_PER_PIXEL = 0.4;

/** Blickrichtungen in Grad. yaw 0 schaut dem Roboter ins Gesicht, bei 180 blickt man wie er nach vorn. */
export const VIEWS = {
  diagonal: { yaw: 35, pitch: 28 },
  front: { yaw: 0, pitch: 8 },
  side: { yaw: 90, pitch: 8 },
  top: { yaw: 180, pitch: 89.9 },
};

/** Schneidematte mit Zentimeter-Raster, jede fünfte Linie kräftiger. */
function drawMat() {
  const scale = 5; // Pixel je Millimeter
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = MAT_MM * scale;
  const context = canvas.getContext('2d');
  context.scale(scale, scale);
  context.fillStyle = '#1f6b4f';
  context.fillRect(0, 0, MAT_MM, MAT_MM);
  const edge = 20;
  context.strokeStyle = '#d9f2e4';
  context.fillStyle = '#d9f2e4';
  context.font = '500 5px "IBM Plex Sans", system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  for (let i = 0; i <= (MAT_MM - 2 * edge) / 10; i++) {
    const at = edge + 10 * i;
    context.globalAlpha = i % 5 === 0 ? 0.6 : 0.22;
    context.lineWidth = i % 5 === 0 ? 0.6 : 0.4;
    context.beginPath();
    context.moveTo(at, edge);
    context.lineTo(at, MAT_MM - edge);
    context.moveTo(edge, at);
    context.lineTo(MAT_MM - edge, at);
    context.stroke();
    context.globalAlpha = 0.85;
    if (i % 5 === 0) context.fillText(String(i), at, MAT_MM - edge + 7);
    if (i % 5 === 0) context.fillText(String(i), edge - 7, MAT_MM - at);
  }
  context.font = '500 9px "IBM Plex Sans", system-ui, sans-serif';
  context.fillText('Vorn', MAT_MM / 2, edge / 2);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Zeichnet den Roboter auf das Canvas. Wirft einen Fehler, wenn der Browser kein WebGL kann. */
export function createScene(canvas, { prefersReducedMotion }) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  const camera = new PerspectiveCamera(28, 1, 50, 2000);

  const edgeMaterial = new MeshStandardMaterial({ color: 0x185540, roughness: 0.9 });
  const topMaterial = new MeshStandardMaterial({ map: drawMat(), roughness: 0.9 });
  const mat = new Mesh(new BoxGeometry(MAT_MM, 3, MAT_MM), [edgeMaterial, edgeMaterial, topMaterial, edgeMaterial, edgeMaterial, edgeMaterial]);
  mat.position.y = -1.5;
  mat.receiveShadow = true;
  scene.add(mat);

  const model = createRobotModel();
  scene.add(model.object);
  scene.add(new HemisphereLight(0xffffff, 0x9db8aa, 2));
  const lamp = new DirectionalLight(0xfff4e6, 2.6);
  lamp.position.set(-110, 260, -130);
  lamp.castShadow = true;
  Object.assign(lamp.shadow.camera, { left: -130, right: 130, top: 130, bottom: -130, near: 50, far: 500 });
  lamp.shadow.mapSize.set(2048, 2048);
  lamp.shadow.radius = 3;
  lamp.shadow.normalBias = 0.5;
  scene.add(lamp);

  let view = { ...VIEWS.diagonal };
  let shown = null; // Winkel, die gerade zu sehen sind
  let target = null;
  let frame = 0;
  let previousMs;

  function requestRender() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  /** Dreht die Beine so schnell zum Ziel, wie es die Servos täten. Liefert true, solange sie unterwegs sind. */
  function moveTowardsTarget(nowMs) {
    const step = prefersReducedMotion() ? Infinity : SERVO_DEGREES_PER_MS * Math.min(nowMs - previousMs, 100);
    shown = shown.map((angle, i) => angle + MathUtils.clamp(target[i] - angle, -step, step));
    model.setAngles(shown);
    return shown.some((angle, i) => angle !== target[i]);
  }

  function render(nowMs) {
    frame = 0;
    previousMs ??= nowMs - 16;
    const isMoving = target !== null && moveTowardsTarget(nowMs);
    previousMs = isMoving ? nowMs : undefined;
    // Der Bildausschnitt richtet sich nach der schmaleren Seite.
    const halfFov = Math.min(1, camera.aspect) * Math.tan(MathUtils.degToRad(camera.fov / 2));
    const distance = VISIBLE_RADIUS_MM / halfFov;
    const yaw = MathUtils.degToRad(view.yaw);
    const pitch = MathUtils.degToRad(view.pitch);
    camera.position.set(
      distance * Math.sin(yaw) * Math.cos(pitch), LOOK_AT_MM + distance * Math.sin(pitch), -distance * Math.cos(yaw) * Math.cos(pitch),
    );
    camera.lookAt(0, LOOK_AT_MM, 0);
    renderer.render(scene, camera);
    if (isMoving) requestRender();
  }

  function turn(yaw, pitch) {
    view = { yaw: view.yaw + yaw, pitch: MathUtils.clamp(view.pitch + pitch, 0, 89.9) };
    requestRender();
  }

  const drag = { id: null, x: 0, y: 0 };
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || drag.id !== null) return;
    Object.assign(drag, { id: event.pointerId, x: event.clientX, y: event.clientY });
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag.id) return;
    turn((event.clientX - drag.x) * DEGREES_PER_PIXEL, (event.clientY - drag.y) * DEGREES_PER_PIXEL);
    Object.assign(drag, { x: event.clientX, y: event.clientY });
  });
  canvas.addEventListener('lostpointercapture', () => { drag.id = null; });
  const TURNS = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] };
  canvas.addEventListener('keydown', (event) => {
    if (!TURNS[event.key] || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    turn(...TURNS[event.key]);
  });
  canvas.addEventListener('webglcontextrestored', requestRender);

  new ResizeObserver(() => {
    const { clientWidth, clientHeight } = canvas;
    if (!clientWidth || !clientHeight) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera); // sofort, sonst flackert das geleerte Canvas
    requestRender();
  }).observe(canvas);

  return {
    setAngles(angles) {
      target = [...angles];
      shown ??= target; // die erste Stellung ohne Bewegung
      requestRender();
    },
    highlight(legIndex) {
      model.highlight(legIndex);
      requestRender();
    },
    setView(name) {
      view = { ...VIEWS[name] };
      requestRender();
    },
  };
}
