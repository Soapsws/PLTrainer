import test from 'node:test';
import assert from 'node:assert/strict';
import { arenaDotPitchWorldUnits, formatArenaDimensions } from './world-units.ts';

const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-10, String(actual));

test('map dimensions display in trainer world units, independently of the decorative dot pitch',()=>{
  assert.equal(formatArenaDimensions({width:13.25,height:8}),'13.25 × 8');
  close(arenaDotPitchWorldUnits,.416);
});
