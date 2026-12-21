import {
  BoxGeometry, CircleGeometry, CylinderGeometry, ExtrudeGeometry, Group, MathUtils, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Path, Shape,
} from './three.module.js';
import { ARM_LENGTH, BODY_BELOW_KNEE, LEG_LENGTH, LEG_OFFSET, LEGS, robotPose } from './robot-pose.js';

// Farben wie beim gedruckten Vorbild: Gehäuse orange, Rahmen und Servos dunkel.
const PLASTIC = 0xe8842c;
const DARK = 0x2b2c30;
const HIGHLIGHT = 0x9a3d00;

const material = (color, roughness = 0.6) => new MeshStandardMaterial({ color, roughness });

/** Umriss als Platte der Dicke depth, mittig zur Zeichenebene, mit leicht gebrochenen Kanten. */
function plate(shape, depth) {
  const bevel = 1;
  const geometry = new ExtrudeGeometry(shape, {
    depth: depth - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2,
  });
  return geometry.translate(0, 0, bevel - depth / 2);
}

const outline = (points) => new Shape().setFromPoints(points.map(([x, y]) => ({ x, y })));

function mesh(geometry, meshMaterial, x = 0, y = 0, z = 0) {
  const part = new Mesh(geometry, meshMaterial);
  part.position.set(x, y, z);
  part.castShadow = true;
  part.receiveShadow = true;
  return part;
}

function createBody() {
  const body = new Group();
  const dark = material(DARK);
  const plastic = material(PLASTIC);
  body.add(mesh(new BoxGeometry(58, BODY_BELOW_KNEE, 66), dark, 0, -BODY_BELOW_KNEE / 2, 0));

  // Kopf von der Seite gezeichnet: links hinten, rechts vorn. Danach nach vorn gedreht.
  const profile = outline([[-32, 0], [32, 0], [25, 30], [8, 33], [-30, 14]]);
  const head = mesh(plate(profile, 31), plastic);
  head.rotation.y = Math.PI / 2;
  body.add(head);
  for (const x of [-10.5, 10.5]) body.add(mesh(plate(outline([[-4, -3], [4, -3], [3, 6], [-3, 6]]), 7), plastic, x, 34, -19));

  // Display mit schlichtem Gesicht. Die Vorderseite ist geneigt wie im Profil oben.
  const face = new Group();
  face.position.set(0, 16, -29.2);
  face.rotation.set(-Math.atan2(7, 30), Math.PI, 0, 'YXZ');
  face.add(mesh(new BoxGeometry(25, 15, 1.2), material(0x0c0d0f, 0.25)));
  const light = new MeshBasicMaterial({ color: 0xe8f6ff });
  for (const x of [-6, 6]) {
    const eye = mesh(new CircleGeometry(1.8, 24), light, x, 1, 0.7);
    eye.castShadow = false;
    face.add(eye);
  }
  body.add(face);
  return body;
}

/** Ein Bein für vorn rechts. Die anderen entstehen durch Spiegeln. */
function createLeg() {
  const plastic = material(PLASTIC);
  const dark = material(DARK);
  const hip = new Group();
  hip.add(mesh(new BoxGeometry(12, 15, 22), dark, 0, 7.5, 0));
  hip.add(mesh(plate(outline([[-8, 16], [16, 16], [16, 20], [-8, 20]]), 17), plastic));
  const arm = new Shape();
  arm.moveTo(-4, 16);
  arm.lineTo(-4, 20);
  arm.lineTo(24, 20);
  arm.quadraticCurveTo(ARM_LENGTH + 6, 19, ARM_LENGTH + 6, 0);
  arm.absarc(ARM_LENGTH, 0, 6, 0, -Math.PI, true);
  arm.quadraticCurveTo(ARM_LENGTH - 6, 14, 20, 16);
  hip.add(mesh(plate(arm, 8), plastic));

  const knee = new Group();
  knee.position.set(ARM_LENGTH, 0, -LEG_OFFSET);
  const shin = new Shape();
  shin.absarc(0, 0, 7, 0, Math.PI, false);
  shin.lineTo(-7, -20);
  shin.lineTo(-3, -LEG_LENGTH);
  shin.lineTo(3, -LEG_LENGTH);
  shin.lineTo(7, -20);
  shin.holes.push(new Path().setFromPoints([{ x: -3, y: -23 }, { x: 3, y: -23 }, { x: 0.8, y: -37 }, { x: -0.8, y: -37 }]));
  knee.add(mesh(plate(shin, 8), plastic));
  knee.add(mesh(new BoxGeometry(12, 23, 9), dark, 0, -6, -8.5));
  const axle = mesh(new CylinderGeometry(2.5, 2.5, 22, 16), dark, 0, 0, 5);
  axle.rotation.x = Math.PI / 2;
  knee.add(axle);
  const foot = new Group();
  foot.position.y = -LEG_LENGTH;
  knee.add(foot);
  hip.add(knee);
  return { hip, knee, foot, plastic };
}

/** Der Roboter in Millimetern: x nach rechts, y nach oben, -z nach vorn. Der Boden liegt bei y = 0. */
export function createRobotModel() {
  const object = new Group();
  object.add(createBody());
  const legs = LEGS.map(({ side, end }) => {
    const leg = createLeg();
    const mount = new Group();
    mount.scale.set(side, 1, end);
    mount.add(leg.hip);
    object.add(mount);
    return { ...leg, mount };
  });

  function setAngles(angles) {
    const pose = robotPose(angles);
    object.position.y = pose.kneeHeight;
    pose.legs.forEach(({ heading, lift, hip }, i) => {
      legs[i].mount.position.set(hip.right, 0, -hip.front);
      legs[i].hip.rotation.y = MathUtils.degToRad(LEGS[i].end * heading);
      legs[i].knee.rotation.z = MathUtils.degToRad(lift);
    });
  }

  return {
    object,
    feet: legs.map(({ foot }) => foot),
    setAngles,
    /** Hebt ein Bein hervor, Nummer wie in LEGS. Ohne Nummer keins. */
    highlight(index) {
      legs.forEach(({ plastic }, i) => plastic.emissive.set(i === index ? HIGHLIGHT : 0));
    },
  };
}
