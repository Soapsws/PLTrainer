import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultConfig, newRoom, validateConfig } from '../domain/model.ts';
import { advanceTo, queueDirection } from '../simulation/engine.ts';
import { createRunWithoutJitter as createRun } from '../simulation/run-test-fixtures.ts';
import { calibratedProfile, physicsProfileFor } from './profile.ts';
import { dalraeProfile } from './dalrae-profile.ts';

test('reference length defaults apply to new runs and saved custom lengths are valid', () => {
  assert.equal(defaultConfig.startingScore, 0);
  assert.throws(() => validateConfig({startingScore:-1,latencyMs:0}), /0–6600/);
  const run = createRun(newRoom(),defaultConfig);
  assert.equal(run.profile,calibratedProfile);
  assert.equal(physicsProfileFor(undefined),calibratedProfile);
  assert.equal(run.head.x-run.body.at(-1)!.x,2);
  const room = newRoom();
  room.spawn.x = 8;
  const scored = createRun(room, {startingScore:100, latencyMs:0});
  assert.equal(scored.bodyState.score,100);
  assert.equal(scored.bodyState.targetLength,5);
  assert.equal(scored.head.x-scored.body.at(-1)!.x,5);
  assert.equal(dalraeProfile.growth.thicknessForLength(2),.05);
  assert.equal(dalraeProfile.growth.thicknessForLength(22),.07);
});

test('camera uses server-advertised zoom and the reference viewport scaling formula', () => {
  const zoom = dalraeProfile.camera.scaleForLength;
  assert.ok(Math.abs(zoom(2,{width:1500,height:850}) - 92)<1e-10);
  assert.ok(Math.abs(zoom(22,{width:1500,height:850}) - 69)<1e-10);
  assert.ok(Math.abs(zoom(2,{width:3000,height:850}) - 184)<1e-10);
});

test('Cal v1 owns distinct food, growth, turn and camera rules with the same provisional settings',()=>{
  for(const rule of ['food','growth','timing','camera'] as const) {
    assert.notEqual(calibratedProfile[rule],dalraeProfile[rule]);
  }
  for(const score of [0,10,95,148,4000,6600]) {
    const length = dalraeProfile.growth.lengthForScore(score);
    assert.equal(calibratedProfile.growth.lengthForScore(score),length);
    assert.equal(calibratedProfile.growth.thicknessForLength(length),dalraeProfile.growth.thicknessForLength(length));
    const viewport = {width:900,height:720};
    assert.equal(calibratedProfile.camera.scaleForLength(length,viewport),dalraeProfile.camera.scaleForLength(length,viewport));
  }
  assert.equal(calibratedProfile.camera.easeScale(92,69,.025),dalraeProfile.camera.easeScale(92,69,.025));
});

test('Cal v1 can change food, growth and turn rules without changing the reference profile',()=>{
  const room = {...newRoom(),obstacles:[],food:[{x:5.8,y:14}]};
  const experimental = {
    ...calibratedProfile,
    food:{...calibratedProfile.food!,pickupRadius:1,scorePerPickup:24},
    growth:{...calibratedProfile.growth,lengthForScore:(score:number)=>3+score/10},
    timing:{...calibratedProfile.timing,scheduleInput:(time:number)=>time+.4},
  };
  const calibrated = createRun(room,defaultConfig,experimental);
  const reference = createRun(room,defaultConfig,dalraeProfile);
  for(const run of [calibrated,reference]) {
    queueDirection(run,'up',.2);
    advanceTo(run,.3);
  }
  assert.equal(calibrated.bodyState.score,24);
  assert.equal(calibrated.bodyState.targetLength,5.4);
  assert.equal(calibrated.direction,'right');
  assert.equal(reference.bodyState.score,10);
  assert.equal(reference.bodyState.targetLength,2.3);
  assert.equal(reference.direction,'up');
});

test('nearest Euclidean edge including endpoints stands in for the reference rubbing segment', () => {
  const edge = [{id:'rail',x:2,y:10,width:10,height:1,boostable:true}];
  const boost = dalraeProfile.boost;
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
  const collide = dalraeProfile.collision.firstCollision;
  assert.equal(collide(motion, arena, [], null, body), null);
  assert.equal(collide(motion, arena, [], null, body, ()=>0)?.detail, 'self');
});
