import test from 'node:test';import assert from 'node:assert/strict';import {newRoom,type RoomDefinition} from '../domain/model.ts';import {calibratedProfile,foodPickupRules} from '../physics/calibrated-profile.ts';import { advanceTo, createRun as createJitteredRun, findBoostSurface, queueDirection, queueManualBoost } from './engine.ts';
import { updateFoodTick } from './body-state.ts';
import { createRunWithoutJitter as createRun, createTraceRecordingWithoutJitter } from './run-test-fixtures.ts';
import { minSnakeThickness, maxSnakeThickness } from '../physics/snake-size.ts';
const room=()=>{const r=newRoom();r.obstacles=[];r.goal=null;r.spawn={x:10,y:10,direction:'right'};return r};
test('a long gap between frames allows steering afterward if the run survives', () => {
  const s = createRun(room());
  advanceTo(s, .1);
  advanceTo(s, 4);
  assert.equal(s.result, null);
  assert.ok(Math.abs(s.head.x - 16) < 1e-8);
  queueDirection(s, 'down', 4);
  advanceTo(s, 4.5);
  assert.equal(s.direction, 'down');
  assert.ok(Math.abs(s.head.y - 10.75) < 1e-8);
});

test('a long gap between frames records the collision time instead of the return time', () => {
  const r = room();
  r.obstacles.push({id:'wall', x:13, y:9, width:.05, height:2, boostable:false});
  const s = createRun(r);
  advanceTo(s, .1);
  advanceTo(s, 20);
  assert.equal(s.result?.detail, 'wall');
  assert.deepEqual(s.result?.position, {x:13,y:10});
  assert.ok(Math.abs(s.result!.elapsed - 2) < 1e-8);
});
test('the body grows forward from spawn and then moves at full length', () => {
  const map = room();
  const run = createRun({...map,startingScore:95});
  assert.deepEqual(run.body,[{x:10,y:10},{x:10,y:10}]);
  advanceTo(run,1);
  assert.ok(Math.abs(run.head.x-11.5)<1e-8);
  assert.deepEqual(run.body.at(-1),{x:10,y:10});
  advanceTo(run,4);
  assert.ok(Math.abs(run.head.x-run.body.at(-1)!.x-4.85)<1e-8);
});

test('a 4,000-point body keeps its tail at spawn until reaching full length', () => {
  const r = room();
  r.arena.width = 180;
  const s = createRun({...r,startingScore:4000});
  const anchor = {x:10,y:10};
  assert.equal(s.bodyState.targetLength,122);
  assert.equal(s.bodyState.visualLength,0);
  assert.deepEqual(s.body.at(-1),anchor);
  advanceTo(s,81);
  assert.equal(s.result,null);
  assert.deepEqual(s.body.at(-1),anchor);
  assert.ok(Math.abs(s.bodyState.visualLength-121.5)<1e-8);
  advanceTo(s,82);
  assert.equal(s.bodyState.visualLength,122);
  assert.ok(Math.abs(s.body.at(-1)!.x-11)<1e-8);
});

test('a wall behind spawn does not extend the tail backward during growth', () => {
  const r = room();
  r.obstacles = [{id:'behind',x:6,y:9,width:2,height:2,boostable:false}];
  const s = createRun({...r,startingScore:100});
  queueDirection(s,'down',.5);
  advanceTo(s,1.5);
  assert.equal(s.result,null);
  assert.deepEqual(s.body.at(-1),{x:10,y:10});
  assert.ok(Math.abs(s.bodyState.visualLength-2.25)<1e-8);
  advanceTo(s,3.5);
  assert.equal(s.bodyState.visualLength,5);
  assert.ok(Math.abs(s.body.at(-1)!.x-10.25)<1e-8);
});
test('input time independent of render intervals',()=>{const a=createRun({...room(),startingScore:95}),b=createRun({...room(),startingScore:95});queueDirection(a,'down',.23);queueDirection(b,'down',.23);advanceTo(a,1);for(let i=1;i<=120;i++)advanceTo(b,i/120);assert.ok(Math.abs(a.head.x-b.head.x)<1e-6);assert.ok(Math.abs(a.head.y-b.head.y)<1e-6)});
test('a single opposite input is rejected', () => {
  const s = createRun({...room(),startingScore:95});
  queueDirection(s, 'left', .099);
  advanceTo(s, .3);
  assert.equal(s.direction, 'right');
  assert.equal(s.lastTurnAt, null);
});

test('isolated turns execute on the key timestamp with zero latency and jitter', () => {
  const s = createRun({...room(),startingScore:95});
  queueDirection(s, 'up', .101);
  advanceTo(s, .1);
  assert.equal(s.direction, 'right');
  advanceTo(s, .101);
  assert.equal(s.direction, 'up');
  assert.ok(Math.abs(s.lastTurnAt! - .101) < 1e-9);
});

test('turn jitter is bounded by half the profile interval and never makes latency negative',()=>{
  const profile = {...calibratedProfile,timing:{...calibratedProfile.timing,minimumTurnInterval:.02}};
  for (const [latencyMs,sample,expected] of [[40,-1,.130],[40,1,.150],[0,-1,.100],[0,1,.110]] as const) {
    let draws = 0;
    const run = createJitteredRun({...room(),latencyMs},profile,(minimum,maximum)=>{
      draws++;
      assert.equal(minimum,-Math.min(latencyMs/1000,.01));
      assert.equal(maximum,.01);
      return sample;
    });
    queueDirection(run,'left',.09);
    queueDirection(run,'up',.1);
    advanceTo(run,.2);
    assert.equal(draws,1);
    assert.ok(Math.abs(run.lastTurnAt!-expected)<1e-9);
  }
});

test('opposing jitter values cannot reorder queued corners or bypass turn spacing',()=>{
  const profile = {...calibratedProfile,timing:{...calibratedProfile.timing,rapidInputDelay:0}};
  const makeRun = () => {
    const offsets = [.015,-.015];
    const run = createJitteredRun({...room(),latencyMs:30},profile,()=>offsets.shift()!);
    queueDirection(run,'down',.1);
    queueDirection(run,'right',.101);
    return run;
  };
  const run = makeRun();
  advanceTo(run,.1449);
  assert.equal(run.lastTurnAt,null);
  advanceTo(run,.145);
  assert.equal(run.direction,'down');
  assert.equal(run.lastTurnInputAt,.1);
  advanceTo(run,.1749);
  assert.equal(run.direction,'down');
  advanceTo(run,.175);
  assert.equal(run.direction,'right');
  assert.equal(run.lastTurnInputAt,.101);

  const frames = makeRun();
  for (let i=1;i<=30;i++) advanceTo(frames,i*.01);
  advanceTo(run,.3);
  assert.ok(Math.hypot(run.head.x-frames.head.x,run.head.y-frames.head.y)<1e-9);
});

test('executed turns keep their own key timestamp even when a late input is clamped', () => {
  const s = createRun(room());
  advanceTo(s,.1);
  queueDirection(s,'down',.09);
  queueDirection(s,'right',.105);
  advanceTo(s,.13);
  assert.equal(s.direction,'down');
  assert.equal(s.lastTurnInputAt,.09);
  advanceTo(s,.14);
  assert.equal(s.direction,'right');
  assert.equal(s.lastTurnInputAt,.105);
});

test('rapid U-turns queue both corners within and across physics ticks', () => {
  for (const [first, second] of [[.1, .105], [.098, .103], [.1, .1]]) {
    const r = room();
    r.spawn.direction = 'up';
    const s = createRun({...r,startingScore:95});
    queueDirection(s, 'right', first);
    queueDirection(s, 'down', second);

    advanceTo(s, second);
    assert.equal(s.direction, 'right');
    assert.ok(Math.abs(s.lastTurnAt! - first) < 1e-9);
    assert.deepEqual(s.turns.map(turn => turn.direction), ['down']);

    const firstCornerTime = first;

    const secondCornerTime = second + .03;
    advanceTo(s, secondCornerTime);
    assert.equal(s.direction, 'down');
    assert.ok(Math.abs(s.lastTurnAt! - secondCornerTime) < 1e-9);
    assert.ok(secondCornerTime - firstCornerTime >= .03 - 1e-9);
    const [secondCorner, firstCorner] = s.body.slice(1, 3);
    assert.equal(secondCorner.y, firstCorner.y);
    assert.ok(secondCorner.x - firstCorner.x >= .04);
    assert.equal(s.result, null);
  }
});
test('a rapid non-reversing pair preserves input order and adds the reference 30 ms delay',()=>{
  const s=createRun({...room(),startingScore:95});
  queueDirection(s,'down',.1);queueDirection(s,'right',.105);
  advanceTo(s,.134);assert.equal(s.direction,'down');
  advanceTo(s,.135);assert.equal(s.direction,'right');
  assert.ok(Math.abs(s.lastTurnAt!-.135)<1e-9);
});
test('intentionally spaced U-turn inputs are accepted while both corners are still pending',()=>{
  const s=createRun({...room(),startingScore:95,latencyMs:90});
  queueDirection(s,'down',.1);queueDirection(s,'left',.145);
  advanceTo(s,.234);assert.equal(s.direction,'down');
  advanceTo(s,.235);assert.equal(s.direction,'left');
  assert.ok(Math.abs(s.body[1].y-s.body[2].y-calibratedProfile.movement.baseSpeed*.045)<1e-8);
});
test('queued corners cannot execute closer than the minimum time even if their spatial gap has passed',()=>{
  const p={...calibratedProfile,timing:{...calibratedProfile.timing,scheduleInput:(t:number)=>t,rapidInputDelay:0}};
  const s=createRun({...room(),startingScore:95},p);
  queueDirection(s,'down',.1);queueDirection(s,'right',.1);
  advanceTo(s,.129);assert.equal(s.direction,'down');
  advanceTo(s,.13);assert.equal(s.direction,'right');
  assert.ok(Math.abs(s.lastTurnAt!-.13)<1e-9);
});
test('corners split forward motion at the minimum path gap and keep the remaining travel',()=>{
  const p={...calibratedProfile,timing:{...calibratedProfile.timing,scheduleInput:(t:number)=>t,minimumTurnInterval:0,rapidInputDelay:0}};
  const s=createRun({...room(),startingScore:95},p);
  queueDirection(s,'down',.1);queueDirection(s,'right',.1);advanceTo(s,.2);
  assert.equal(s.direction,'right');
  assert.ok(Math.abs(s.body[1].y-s.body[2].y-.04)<1e-8);
  assert.ok(Math.abs(s.head.x-s.body[1].x-(p.movement.baseSpeed*.1-.04))<1e-8);
});
test('rapid turn path is identical across coarse and fine frame advances',()=>{
  const a=createRun({...room(),startingScore:95});
  const b=createRun({...room(),startingScore:95});
  for(const s of [a,b]){queueDirection(s,'down',.1);queueDirection(s,'right',.105);queueDirection(s,'up',.11)}
  advanceTo(a,.3);
  for(let i=1;i<=36;i++)advanceTo(b,i/120);
  assert.equal(a.direction,b.direction);
  assert.ok(Math.hypot(a.head.x-b.head.x,a.head.y-b.head.y)<1e-8);
  assert.equal(a.body.length,b.body.length);
  a.body.forEach((point,i)=>assert.ok(Math.hypot(point.x-b.body[i].x,point.y-b.body[i].y)<1e-8));
});
test('swept thin goal and obstacle',()=>{const r=room();r.goal={x:11,y:9,width:.01,height:2};let s=createRun({...r,startingScore:95});advanceTo(s,1);assert.equal(s.result?.kind,'completed');r.goal=null;r.obstacles=[{id:'wall',x:11,y:9,width:.01,height:2,boostable:false}];s=createRun({...r,startingScore:95});advanceTo(s,1);assert.equal(s.result?.kind,'death')});
test('boost only from boostable surface',()=>{const r=room();r.obstacles=[{id:'rail',x:10,y:10.15,width:8,height:.3,boostable:true}];const a=createRun({...r,startingScore:95},calibratedProfile);advanceTo(a,.5);assert.ok(a.speed>calibratedProfile.movement.baseSpeed);r.obstacles[0].boostable=false;const b=createRun({...r,startingScore:95},calibratedProfile);advanceTo(b,.5);assert.equal(b.speed,calibratedProfile.movement.baseSpeed)});
test('injected timing profile changes execution time',()=>{const p={...calibratedProfile,timing:{...calibratedProfile.timing,scheduleInput:(t:number)=>t+.4}};const s=createRun({...room(),startingScore:95,latencyMs:100},p);queueDirection(s,'down',.2);advanceTo(s,.3);assert.equal(s.direction,'right');advanceTo(s,.7);assert.equal(s.direction,'down')});
test('point head passes with visible body overlap until centerline reaches solid obstacle',()=>{const r=room();r.obstacles=[{id:'near',x:11,y:10.02,width:1,height:2,boostable:false}];const s=createRun({...r,startingScore:95});advanceTo(s,1);assert.equal(s.result,null);assert.ok(s.head.x>11)});
test('rotated snake segments collide at their centerline at high speed regardless of thickness',()=>{
  for (const height of [minSnakeThickness,maxSnakeThickness]) {
    const map = room();
    map.speedMultiplier = 20;
    map.obstacles = [{id:'rail',kind:'snake-segment',rotation:45,x:9.06,y:10-height/2,width:2,height,boostable:false}];
    const run = createRun(map);
    advanceTo(run,1/240);
    assert.equal(run.result?.detail,'rail');
    assert.ok(Math.abs(run.head.x-10.06)<1e-10);
    assert.deepEqual(run.result?.position,run.head);

    // The spawn and head can be within the visible stroke on a parallel pass.
    map.obstacles[0] = {...map.obstacles[0],rotation:0,y:10-height/4};
    const pass = createRun(map);
    advanceTo(pass,.1);
    assert.equal(pass.result,null);
    assert.ok(pass.head.x>11);
  }
});
test('a rotated solid wall collides with its near edge',()=>{
  const map = room();
  map.obstacles = [{id:'wall',rotation:45,x:11,y:9,width:2,height:2,boostable:false}];
  const run = createRun(map);
  advanceTo(run,2);
  assert.equal(run.result?.detail,'wall');
  assert.ok(Math.abs(run.head.x-(12-Math.SQRT2))<1e-10);
});
test('boost samples a rotated snake segment at the cardinal crossing of its centerline',()=>{
  const map = room();
  map.obstacles = [{id:'rail',kind:'snake-segment',rotation:30,x:8,y:10.5,width:4,height:.16,boostable:true}];
  const run = createRun(map);
  assert.equal(run.activeBoost?.id,'rail');
  assert.equal(run.activeBoost?.point.x,10);
  assert.ok(Math.abs(run.activeBoost!.point.y-10.58)<1e-10);
});
test('death position and marker coordinate are the exact obstacle boundary crossing',()=>{const r=room();r.obstacles=[{id:'wall',x:11,y:9,width:.001,height:2,boostable:false}];const s=createRun({...r,startingScore:95});advanceTo(s,1);assert.equal(s.result?.kind,'death');assert.ok(Math.abs(s.head.x-11)<1e-10);assert.deepEqual(s.result?.position,s.head)});
test('room boundary is hit at the actual boundary, independent of zoom and thickness',()=>{const r=room();r.arena.width=12;const p={...calibratedProfile,growth:{...calibratedProfile.growth,thicknessForLength:()=>4},camera:{...calibratedProfile.camera,scaleForScore:()=>100}};const s=createRun({...r,startingScore:95},p);advanceTo(s,2);assert.equal(s.result?.kind,'death');assert.ok(Math.abs(s.head.x-12)<1e-10)});
test('self crossing hits the older body centerline but close parallel movement survives',()=>{const r=room();r.spawn.x=30;const s=createRun({...r,startingScore:600});s.body=[{x:10,y:10},{x:10,y:7},{x:12,y:7},{x:12,y:12},{x:8,y:12},{x:8,y:10}];s.head={x:10,y:10};s.direction='right';advanceTo(s,1.5);assert.equal(s.result?.kind,'death');assert.equal(s.result?.detail,'self');assert.ok(Math.abs(s.head.x-12)<1e-10);
  const t=createRun({...r,startingScore:600});t.body=[{x:10,y:10},{x:10,y:7},{x:12,y:7},{x:12,y:10.04},{x:8,y:10.04},{x:8,y:10}];t.head={x:10,y:10};t.direction='right';advanceTo(t,.4);assert.equal(t.result,null)});
test('active boost source follows eligible surface and clears while speed decays',()=>{const r=room();r.obstacles=[{id:'rail',x:10,y:10.15,width:2,height:.2,boostable:true}];const s=createRun({...r,startingScore:95});assert.equal(s.activeBoost?.id,'rail');advanceTo(s,1.72);assert.equal(s.activeBoost,null);assert.ok(s.speed>calibratedProfile.movement.baseSpeed)});
test('following any arena border preserves base speed and shows no boost source',()=>{
  const r = room();
  const spawns:RoomDefinition['spawn'][] = [
    {x:10,y:.5,direction:'right'},
    {x:10,y:r.arena.height-.5,direction:'right'},
    {x:.5,y:10,direction:'down'},
    {x:r.arena.width-.5,y:10,direction:'down'},
  ];
  for (const spawn of spawns) {
    const run = createRun({...r,spawn,startingScore:95});
    advanceTo(run,1);
    assert.equal(run.result,null);
    assert.equal(run.activeBoost,null);
    assert.equal(findBoostSurface(run,Infinity),null);
    assert.equal(run.speed,calibratedProfile.movement.baseSpeed);
  }
});
test('maximum provisional speed cannot tunnel through a thin obstacle',()=>{const r=room();r.obstacles=[{id:'thin',x:10.025,y:9,width:.0001,height:2,boostable:false}];const p={...calibratedProfile,movement:{...calibratedProfile.movement,baseSpeed:9.7}};const s=createRun({...r,startingScore:95},p);advanceTo(s,1/240);assert.equal(s.result?.kind,'death');assert.ok(Math.abs(s.head.x-10.025)<1e-10)});

test('nearer surface accelerates faster without changing the speed ceiling',()=>{
  const rail={id:'rail',x:8,y:10.2,width:20,height:.2,boostable:true};
  const near=room(),far=room();near.obstacles=[rail];far.obstacles=[rail];far.spawn.y=9.6;
  const a=createRun({...near,startingScore:95}),b=createRun({...far,startingScore:95});
  advanceTo(a,.5);advanceTo(b,.5);
  assert.ok(a.speed>b.speed);
  assert.ok(b.speed>calibratedProfile.movement.baseSpeed);
  advanceTo(a,20);assert.ok(a.speed<=calibratedProfile.movement.candidateHighSpeed);
});
test('turning preserves speed, and stepped surfaces can become the new source',()=>{
  const r=room();r.obstacles=[{id:'first',x:8,y:10.3,width:2.7,height:.2,boostable:true},{id:'step',x:10.7,y:10.2,width:5,height:.2,boostable:true}];
  const p={...calibratedProfile,timing:{...calibratedProfile.timing,scheduleInput:(t:number)=>t}};
  const s=createRun({...r,startingScore:95},p);
  assert.equal(s.activeBoost?.id,'first');
  advanceTo(s,.7);
  assert.equal(s.activeBoost?.id,'step');
  assert.ok(s.speed>calibratedProfile.movement.baseSpeed);
  const speed=s.speed;queueDirection(s,'down',s.time);advanceTo(s,s.time);
  assert.equal(s.speed,speed);
  assert.equal(s.direction,'down');
});

test('food picks up strictly inside the pickup radius',()=>{
  const r = room();
  r.spawn = {x:.6,y:.6,direction:'right'};
  const inside = {x:1,y:1};
  const onRadius = {x:1.2,y:.6};
  const outside = {x:1.1,y:1.1};
  r.food = [inside,onRadius,outside];

  const run = createRun(r,{...calibratedProfile,food:foodPickupRules});
  updateFoodTick(run);
  assert.equal(run.bodyState.score,10);
  assert.deepEqual(run.bodyState.food,[onRadius,outside]);
  assert.deepEqual(run.bodyState.collectedFood,[{...inside,time:0}]);
});

test('every game mode and trace recording use the merged boost profile with food paused',()=>{
  const open = {...room(),startingScore:400,food:[{x:10.5,y:10}]};
  const runs = [
    createRun({...open,mode:'freestyle'}),
    createRun({...open,mode:'navigation',goal:{x:24,y:9,width:2,height:2}}),
    createRun({...open,mode:'tracer',trace:[{x:10,y:10},{x:24,y:10}]}),
    createRun({...open,mode:'survival'}),
    createTraceRecordingWithoutJitter(open),
  ];
  const boost = {charge:0,speed:1.5};
  for (let tick=0;tick<12;tick++) calibratedProfile.rubbing!.advance(boost,0);
  for (const run of runs) {
    assert.equal(run.profile,calibratedProfile);
    assert.equal(run.nextFoodTick,Infinity);
    assert.deepEqual(run.bodyState.food,[]);
    queueManualBoost(run,true,0);
    advanceTo(run,.4);
    assert.deepEqual(run.rubbing,boost);
    assert.equal(run.bodyState.score,400);
    assert.equal(run.bodyState.pendingFoodLength,0);
    assert.deepEqual(run.room.food,open.food);
  }
});

test('Shift overrides eating acceleration when food is enabled and does not defer it until release',()=>{
  const withFoodProfile = {...calibratedProfile,food:foodPickupRules};
  const empty = {...room(),startingScore:400};
  const meal = {...empty,food:[{x:10.5,y:10},{x:10.6,y:10},{x:10.7,y:10}]};
  const manual = createRun(empty,withFoodProfile), eatingWithShift = createRun(meal,withFoodProfile);
  for (const run of [manual,eatingWithShift]) {
    queueManualBoost(run,true,0);
    advanceTo(run,.4);
  }
  assert.equal(eatingWithShift.bodyState.score,430);
  assert.ok(eatingWithShift.bodyState.pendingFoodLength>0);
  assert.equal(eatingWithShift.speed,manual.speed);
  for (const run of [manual,eatingWithShift]) {
    advanceTo(run,.82);
    queueManualBoost(run,false,.82);
    advanceTo(run,1.05);
  }
  assert.equal(eatingWithShift.bodyState.pendingFoodLength,0);
  assert.deepEqual(eatingWithShift.rubbing,manual.rubbing);

  const natural = createRun(meal,withFoodProfile);
  advanceTo(natural,.4);
  assert.ok(natural.speed>calibratedProfile.movement.baseSpeed);
});

test('manual boost uses maximum rubbing rate in every mode and overrides a wall until release', () => {
  const open = room();
  const rail = {id:'rail',x:8,y:10.7,width:20,height:.2,boostable:true};
  const maxRail = {...rail,y:10.1};
  const fullRate = createRun({...open,obstacles:[maxRail]});
  const wallOnly = createRun({...open,obstacles:[rail]});
  advanceTo(fullRate,.75);
  advanceTo(wallOnly,.75);
  assert.ok(fullRate.rubbing!.charge>wallOnly.rubbing!.charge);

  const freestyle:RoomDefinition = {...open,mode:'freestyle'};
  const navigation:RoomDefinition = {...open,mode:'navigation',goal:{x:25,y:9,width:2,height:2}};
  const tracer:RoomDefinition = {...open,mode:'tracer',trace:[{x:10,y:10},{x:24,y:10}]};
  const survival:RoomDefinition = {...open,mode:'survival',obstacles:[rail]};
  for (const map of [freestyle,navigation,tracer,survival]) {
    const run = createRun(map);
    queueManualBoost(run,true,0);
    advanceTo(run,.75);
    assert.equal(run.manualBoost,true);
    assert.deepEqual(run.rubbing,fullRate.rubbing);
    assert.equal(run.speed,fullRate.speed);

    queueManualBoost(run,false,run.time);
    advanceTo(run,1.25);
    assert.equal(run.manualBoost,false);
    if (run.activeBoost) assert.equal(run.rubbing!.charge,fullRate.rubbing!.charge);
    else assert.ok(run.rubbing!.charge < fullRate.rubbing!.charge);
  }
});
