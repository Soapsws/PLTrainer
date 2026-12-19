import test from 'node:test';
import assert from 'node:assert/strict';
import { newRoom, validateRoom } from '../domain/model.ts';
import { advanceTo, queueDirection } from '../simulation/engine.ts';
import { createRunWithoutJitter as createRun } from '../simulation/run-test-fixtures.ts';
import { calibratedProfile, foodPickupRules } from './calibrated-profile.ts';

test('calibrated length defaults apply to new runs and saved custom lengths are valid', () => {
  assert.equal(validateRoom(newRoom()).startingScore, 0);
  assert.throws(() => validateRoom({...newRoom(),startingScore:-1}), /0–100,000/);
  const run = createRun(newRoom());
  assert.equal(run.profile,calibratedProfile);
  assert.equal(run.bodyState.targetLength,2);
  assert.deepEqual(run.body.at(-1),run.head);
  const room = newRoom();
  room.spawn.x = 8;
  const scored = createRun({...room,startingScore:100});
  assert.equal(scored.bodyState.score,100);
  assert.equal(scored.bodyState.targetLength,5);
  assert.deepEqual(scored.body.at(-1),scored.head);
  assert.equal(calibratedProfile.growth.thicknessForLength(2),.05);
  assert.equal(calibratedProfile.growth.thicknessForLength(22),.07);
});

test('a 100,000-point start uses the existing growth and thickness rules', () => {
  const room = validateRoom({...newRoom(),startingScore:100_000});
  assert.throws(()=>validateRoom({...room,startingScore:100_001}), /0–100,000/);
  const run = createRun(room);
  assert.equal(run.bodyState.score,100_000);
  assert.equal(run.bodyState.targetLength,3_002);
  assert.equal(run.profile.growth.thicknessForLength(run.bodyState.targetLength),.16);
  advanceTo(run,.5);
  assert.equal(run.result,null);
  assert.deepEqual(run.body.at(-1),{x:room.spawn.x,y:room.spawn.y});
});

test('camera follows Dalrae’s score range and viewport scaling', () => {
  const zoom = calibratedProfile.camera.scaleForScore;
  const viewport = calibratedProfile.camera.nominalViewport;
  assert.ok(Math.abs(zoom(0,viewport) - 92)<1e-10);
  assert.ok(Math.abs(zoom(100 / 1.5 * 5,viewport) - 80.5)<1e-10);
  assert.ok(Math.abs(zoom(4_000,viewport) - 69)<1e-10);
  assert.equal(zoom(4_000,viewport),zoom(100_000,viewport));
  assert.ok(Math.abs(zoom(0,{width:3000,height:850}) - 184)<1e-10);
});

test('injected food, growth and turn rules leave calibrated runs unchanged',()=>{
  const room = {...newRoom(),obstacles:[],food:[{x:5.8,y:14}]};
  const experimental = {
    ...calibratedProfile,
    food:{...foodPickupRules,pickupRadius:1,scorePerPickup:24},
    growth:{...calibratedProfile.growth,lengthForScore:(score:number)=>3+score/10},
    timing:{...calibratedProfile.timing,scheduleInput:(time:number)=>time+.4},
  };
  const calibrated = createRun(room,experimental);
  const normal = createRun(room,calibratedProfile);
  for(const run of [calibrated,normal]) {
    queueDirection(run,'up',.2);
    advanceTo(run,.3);
  }
  assert.equal(calibrated.bodyState.score,24);
  assert.equal(calibrated.bodyState.targetLength,5.4);
  assert.equal(calibrated.direction,'right');
  assert.equal(normal.bodyState.score,0);
  assert.equal(normal.bodyState.targetLength,2);
  assert.equal(normal.direction,'up');
});

test('rubbing projects perpendicularly inside parallel segments', () => {
  const edge = [{id:'rail',x:2,y:10,width:10,height:1,boostable:true}];
  const boost = calibratedProfile.boost;
  const source = (x:number,y:number)=>boost.sourceAt({x,y},'right',{width:20,height:20},edge,boost.distance,false,boost.cornerEligible);
  assert.deepEqual(source(12,9.6)?.point,{x:12,y:10});
  assert.equal(source(12.3,9.6),null);
  assert.equal(source(12.6,9.4),null);
  edge[0].boostable=false;
  assert.equal(source(12,9.6),null);
});
test('self collision includes a tail that remains anchored while growing', () => {
  const motion = {from:{x:3,y:3}, to:{x:5,y:3}};
  const body = [motion.from, {x:3,y:5}, {x:4,y:5}, {x:4,y:2.95}];
  const arena = {width:10,height:10};
  const collide = calibratedProfile.collision.firstCollision;
  assert.equal(collide(motion, arena, [], null, body), null);
  assert.equal(collide(motion, arena, [], null, body, ()=>0)?.detail, 'self');
});

test('self collision ignores departure from the attached corner but detects travel into it', () => {
  const corner = {x:5,y:5};
  const body = [corner,corner,{x:4,y:5}];
  const arena = {width:10,height:10};
  const collide = calibratedProfile.collision.firstCollision;
  assert.equal(collide({from:corner,to:{x:5,y:6}},arena,[],null,body),null);
  assert.deepEqual(collide({from:corner,to:{x:4.9,y:5}},arena,[],null,body),
    {fraction:0,kind:'death',detail:'self'});
});
