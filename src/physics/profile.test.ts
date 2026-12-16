import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultConfig, newRoom, validateConfig } from '../domain/model.ts';
import { createRun } from '../simulation/engine.ts';
import { provisionalGeometry as measured } from './measurements.ts';
import { defaultProfile } from './profile.ts';

test('minimum geometry is the default and cannot be undercut through settings', () => {
  assert.equal(defaultConfig.startingLength, measured.minimumPlayerLength);
  assert.throws(() => validateConfig({startingLength:4.84,latencyMs:0}), /4.85/);
  const run=createRun(newRoom(),defaultConfig);
  assert.ok(Math.abs(run.head.x-run.body.at(-1)!.x-4.85)<1e-10);
  assert.equal(defaultProfile.dimensions.thicknessForLength(4.85),0.115);
  assert.notEqual(defaultProfile.dimensions.thicknessForLength(4.85),defaultProfile.collision.clearance);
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
  assert.equal(defaultProfile.boost.eligible({x:5,y:8.25},'right',edge,1.76),true);
  assert.equal(defaultProfile.boost.eligible({x:5,y:8.23},'right',edge,1.76),false);
  assert.equal(defaultProfile.boost.eligible({x:5,y:8.25},'down',edge,1.76),false);
  edge[0].boostable=false;
  assert.equal(defaultProfile.boost.eligible({x:5,y:8.25},'right',edge,1.76),false);
});
