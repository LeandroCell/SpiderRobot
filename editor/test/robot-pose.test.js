import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRobotModel } from '../robot-model.js';
import { LEGS, robotPose } from '../robot-pose.js';
import { SERVO_NAMES } from '../robot-client.js';
import { Vector3 } from '../three.module.js';

const REST = Array(8).fill(90);
const STAND = [135, 45, 45, 135, 0, 180, 0, 180];
const with_ = (servo, angle, base = REST) => base.with(SERVO_NAMES.indexOf(servo), angle);
const leg = (angles, name) => robotPose(angles).legs[LEGS.findIndex((l) => l.name === name)];

test('assigns every servo to exactly one joint, named like in Sesame', () => {
  assert.deepEqual(LEGS.map(({ name, hip, knee }) => [name, SERVO_NAMES[hip], SERVO_NAMES[knee]]), [
    ['Vorn links', 'L1', 'L3'], ['Vorn rechts', 'R1', 'R3'], ['Hinten links', 'L2', 'L4'], ['Hinten rechts', 'R2', 'R4'],
  ]);
});

test('at rest all legs point sideways and the body lies on the ground', () => {
  const { legs } = robotPose(REST);
  for (const { heading, lift, onGround } of legs) assert.deepEqual([heading, lift, onGround], [0, 90, false]);
});

test('standing spreads the legs like an X with all feet on the ground', () => {
  const { legs } = robotPose(STAND);
  assert.deepEqual(legs.map(({ heading }) => heading), [45, 45, -45, -45]);
  assert.ok(legs.every(({ lift, onGround }) => lift === 0 && onGround));
  assert.ok(robotPose(STAND).kneeHeight > robotPose(REST).kneeHeight);
});

// Richtungen aus der Winkelskizze von Sesame (docs/build-guide/assets/sesame-angle-guide.png)
test('turns each hip in the direction of the Sesame drawing', () => {
  assert.equal(leg(with_('R1', 180), 'Vorn rechts').heading, 90);
  assert.equal(leg(with_('L1', 0), 'Vorn links').heading, 90);
  assert.equal(leg(with_('R2', 0), 'Hinten rechts').heading, -90);
  assert.equal(leg(with_('L2', 180), 'Hinten links').heading, -90);
});

test('lowers each knee in the direction of the Sesame drawing', () => {
  for (const [servo, down, name] of [['R3', 180, 'Vorn rechts'], ['L3', 0, 'Vorn links'], ['R4', 0, 'Hinten rechts'], ['L4', 180, 'Hinten links']]) {
    assert.equal(leg(with_(servo, down), name).lift, 0, servo);
    assert.equal(leg(with_(servo, 180 - down), name).lift, 180, servo);
  }
});

test('a raised foot is not on the ground', () => {
  const { legs } = robotPose(with_('R3', 130, STAND));
  assert.deepEqual(legs.map(({ onGround }) => onGround), [true, false, true, true]);
});

test('the 3D model puts every foot where the calculation says', () => {
  const model = createRobotModel();
  for (const angles of [REST, STAND, [170, 18, 78, 106, 14, 143, 10, 148], [0, 180, 180, 0, 180, 0, 180, 0]]) {
    model.setAngles(angles);
    model.object.updateMatrixWorld(true);
    robotPose(angles).legs.forEach(({ foot }, i) => {
      const { x, y, z } = model.feet[i].getWorldPosition(new Vector3());
      const difference = Math.hypot(x - foot.right, y - foot.up, z + foot.front);
      assert.ok(difference < 1e-6, `${LEGS[i].name}: ${difference}`);
    });
  }
});
