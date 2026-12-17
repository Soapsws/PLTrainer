import test from 'node:test';
import assert from 'node:assert/strict';
import { dalraeWorldCandidates as world, referenceRubIncrement, referenceSpeedAfterTick } from './reference.ts';
import { arenaDotPitchWorldUnits, formatArenaDimensions } from './world-units.ts';

const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-10, String(actual));

test('reference movement and growth use trainer world units and seconds', () => {
  assert.equal(world.baseSpeed, 1.5);
  close(world.rubbingSpeedCeiling, 2.7);
  close(world.foodBoostSpeedCeiling, 3.03);
  assert.equal(world.rubbingRadius, .8);
  assert.equal(world.defaultLength, 2);
  assert.equal(world.foodLengthIncrement, .3);
});

test('map dimensions display in trainer world units, independently of the decorative dot pitch',()=>{
  assert.equal(formatArenaDimensions({width:13.25,height:8}),'13.25 × 8');
  close(arenaDotPitchWorldUnits,.416);
});

test('reference tick applies distance plateau, cap rejection, combo ramp and decay', () => {
  assert.equal(referenceRubIncrement(.1), 3);
  assert.equal(referenceRubIncrement(.2), 3);
  assert.equal(referenceRubIncrement(.6), 1.5);
  assert.equal(referenceRubIncrement(.8), 0);
  close(referenceSpeedAfterTick(1.5, .2, false), 1.518);
  close(referenceSpeedAfterTick(1.5, .6, false), 1.509);
  close(referenceSpeedAfterTick(2.694, .2, false), 2.694);
  close(referenceSpeedAfterTick(2.7, null, false), 2.694);
  close(referenceSpeedAfterTick(3.024, null, true), 3.03);
  close(referenceSpeedAfterTick(3.03, .2, true), 3.03);
});
