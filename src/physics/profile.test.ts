import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultConfig, newRoom, validateConfig } from '../domain/model.ts';
import { createRun } from '../simulation/engine.ts';
import { provisionalGeometry as measured } from './measurements.ts';
import { defaultProfile } from './profile.ts';
import { referenceRateNormalizedToBase } from './reference.ts';

test('minimum geometry is the default and cannot be undercut through settings', () => {
  assert.equal(defaultConfig.startingLength, measured.minimumPlayerLength);
  assert.throws(() => validateConfig({startingLength:4.84,latencyMs:0}), /4.85/);
  const run=createRun(newRoom(),defaultConfig);
  assert.ok(Math.abs(run.head.x-run.body.at(-1)!.x-4.85)<1e-10);
  assert.equal(defaultProfile.dimensions.thicknessForLength(4.85),0.115);
  assert.equal(defaultProfile.collision.firstCollision({from:{x:1,y:1},to:{x:1.01,y:1}}, {width:20,height:20}, [], null, [{x:1,y:1},{x:1,y:2}]),null);
});

test('camera vertical scope is fixed provisionally and horizontal scope follows aspect ratio', () => {
  const viewport={width:1440,height:900};
  const pxPerUnit=defaultProfile.dimensions.zoomForLength(4.85,viewport);
  assert.ok(Math.abs(viewport.height/pxPerUnit-19.77)<1e-10);
  assert.ok(Math.abs(viewport.width/pxPerUnit-19.77*1440/900)<1e-10);
});

test('observed boost radius is used from centerline to eligible edge', () => {
  const edge=[{id:'rail',x:2,y:10,width:10,height:1,boostable:true}];
  assert.equal(defaultProfile.boost.distance,1.76);
  const source=(x:number,y:number,heading:'right'|'down')=>defaultProfile.boost.sourceAt({x,y},heading,{width:20,height:20},edge,1.76,false,defaultProfile.boost.cornerEligible);
  assert.equal(source(5,8.25,'right')?.id,'rail');
  assert.equal(source(5,8.23,'right'),null);
  assert.equal(source(12.1,8.5,'right'),null); // A diagonal corner is nearby, but its perpendicular projection misses the edge.
  assert.equal(source(5,8.25,'down'),null);
  edge[0].boostable=false;
  assert.equal(source(5,8.25,'right'),null);
});


test('linear acceleration falloff is independent of speed decay and corner policy',()=>{
  const b=defaultProfile.boost,r=b.distance;
  const max=referenceRateNormalizedToBase(measured.baseSpeed).maximumRubAcceleration;
  assert.equal(b.accelerationAtDistance(0,r,b.maxAcceleration,b.curveExponent),max);
  assert.equal(b.accelerationAtDistance(r/2,r,b.maxAcceleration,b.curveExponent),max/2);
  assert.equal(b.accelerationAtDistance(r,r,b.maxAcceleration,b.curveExponent),0);
  assert.equal(b.accelerationAtDistance(r/2,r,b.maxAcceleration,2),max/4);
  assert.equal(b.decayWithoutSource(7,defaultProfile.movement.baseSpeed,b.decayRate,.5),7-b.decayRate*.5);
  assert.equal(b.cornerEligible({x:0,y:0},{x:1,y:1},{x:2,y:1},'right'),false);
});


test('reference size curves retain measured minimum and remain replaceable',()=>{
  const d=defaultProfile.dimensions,min=measured.minimumPlayerLength,viewport={width:1000,height:900};
  assert.equal(d.thicknessForLength(min),measured.minimumVisualThickness);
  assert.ok(Math.abs(d.thicknessForLength(min+20)-measured.minimumVisualThickness*1.4)<1e-12);
  assert.ok(Math.abs(d.zoomForLength(min+20,viewport)/d.zoomForLength(min,viewport)-1/1.4)<1e-12);
  assert.equal(d.lengthAfterPickup(min,.3),min+.3);
});
