import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultConfig, newRoom, validateConfig } from '../domain/model.ts';
import { createRun } from '../simulation/engine.ts';
import { defaultProfile } from './profile.ts';

test('reference length defaults apply to new runs and saved custom lengths are valid', () => {
  assert.equal(defaultConfig.startingScore, 0);
  assert.throws(() => validateConfig({startingScore:-1,latencyMs:0}), /0–6600/);
  const run = createRun(newRoom(),defaultConfig);
  assert.equal(run.head.x-run.body.at(-1)!.x,2);
  const room = newRoom();
  room.spawn.x = 8;
  const scored = createRun(room, {startingScore:100, latencyMs:0});
  assert.equal(scored.referenceTick.score,100);
  assert.equal(scored.referenceTick.targetLength,5);
  assert.equal(scored.head.x-scored.body.at(-1)!.x,5);
  assert.equal(defaultProfile.dimensions.thicknessForLength(2),.05);
  assert.equal(defaultProfile.dimensions.thicknessForLength(22),.07);
});

test('camera uses server-advertised zoom and the reference viewport scaling formula', () => {
  const zoom = defaultProfile.dimensions.zoomForLength;
  assert.ok(Math.abs(zoom(2,{width:1500,height:850}) - 92)<1e-10);
  assert.ok(Math.abs(zoom(22,{width:1500,height:850}) - 69)<1e-10);
  assert.ok(Math.abs(zoom(2,{width:3000,height:850}) - 184)<1e-10);
});

test('nearest Euclidean edge including endpoints stands in for the reference rubbing segment', () => {
  const edge = [{id:'rail',x:2,y:10,width:10,height:1,boostable:true}];
  const boost = defaultProfile.boost;
  const source = (x:number,y:number)=>boost.sourceAt({x,y},'down',{width:20,height:20},edge,boost.distance,false,boost.cornerEligible);
  assert.deepEqual(source(12.3,9.6)?.point,{x:12,y:10});
  assert.equal(source(12.6,9.4),null);
  edge[0].boostable=false;
  assert.equal(source(12.3,9.6),null);
});
test('self collision includes a tail that remains anchored while growing', () => {
  const motion = {from:{x:3,y:3}, to:{x:5,y:3}};
  const body = [motion.from, {x:3,y:5}, {x:4,y:5}, {x:4,y:2.95}];
  const arena = {width:10,height:10};
  const collide = defaultProfile.collision.firstCollision;
  assert.equal(collide(motion, arena, [], null, body), null);
  assert.equal(collide(motion, arena, [], null, body, 2)?.detail, 'self');
});
