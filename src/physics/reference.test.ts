import test from 'node:test';
import assert from 'node:assert/strict';
import {dalraeWorldCandidates,referenceRateNormalizedToBase,referenceThicknessRatio,referenceZoomRatio} from './reference.ts';

test('reference server and client coordinates normalize to nominal grid intervals',()=>{
  assert.equal(dalraeWorldCandidates.baseSpeed,1.5);
  assert.equal(dalraeWorldCandidates.rubbingSpeedCeiling,2.7);
  assert.ok(Math.abs(dalraeWorldCandidates.foodBoostSpeedCeiling-3.03)<1e-12);
  assert.equal(dalraeWorldCandidates.rubbingRadius,.8);
  assert.equal(dalraeWorldCandidates.defaultLength,2);
  assert.equal(dalraeWorldCandidates.foodLengthIncrement,.3);
  assert.equal(dalraeWorldCandidates.zoomLengthSpan,20);
});
test('relative reference dynamics can anchor to empirical base without replacing it',()=>{
  const rates=referenceRateNormalizedToBase(3.61);
  assert.ok(Math.abs(rates.maximumRubAcceleration-.4332)<1e-12);
  assert.ok(Math.abs(rates.decay-.1444)<1e-12);
  assert.equal(referenceThicknessRatio(4.85,4.85),1);
  assert.equal(referenceThicknessRatio(24.85,4.85),1.4);
  assert.ok(Math.abs(referenceZoomRatio(24.85,4.85)-1/1.4)<1e-12);
});
