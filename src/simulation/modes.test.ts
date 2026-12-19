import test from 'node:test';
import assert from 'node:assert/strict';
import { modeFor, newRoom, roomJSON, traceDifficulties, validateRoom, type Hotspot } from '../domain/model.ts';
import { moveTraceCorner, moveTraceStart, snapTracePoint } from '../editor/trace-path.ts';
import { calibratedProfile } from '../physics/calibrated-profile.ts';
import { advanceTo, endTraceRecording, queueDirection } from './engine.ts';
import { createRunWithoutJitter as createRun, createTraceRecordingWithoutJitter as createTraceRecording } from './run-test-fixtures.ts';
import { advanceHotspotSchedule, createHotspotSchedule, hotspotPhase } from './modes.ts';
import { liveTraceAccuracy, sampleTrace, traceAccuracy } from './trace-scoring.ts';

function openRoom() {
  return {...newRoom(), obstacles:[], spawn:{x:5,y:10,direction:'right' as const}};
}

test('new maps are Freestyle and old goal maps stay Navigation', () => {
  const map = openRoom();
  const goal = {x:6,y:9,width:1,height:2};
  assert.equal(modeFor(map),'freestyle');
  const oldMap = validateRoom({...map,goal});
  assert.equal(modeFor(oldMap),'navigation');
  const navigation = createRun(oldMap);
  advanceTo(navigation,2);
  assert.equal(navigation.result?.kind,'completed');

  const freestyle = createRun(validateRoom({...map,goal,mode:'freestyle'}));
  advanceTo(freestyle,2);
  assert.equal(freestyle.result,null);
});

test('Tracer matches the same ordered route at different speeds and penalizes an early turn', () => {
  const map = validateRoom({...openRoom(), mode:'tracer', trace:[{x:8,y:8},{x:11,y:8},{x:11,y:11}]});
  assert.deepEqual(validateRoom(JSON.parse(roomJSON(map))),map);
  assert.deepEqual(map.spawn,openRoom().spawn);
  for (const speed of [1.5,3]) {
    const profile = {...calibratedProfile, food:undefined, rubbing:undefined, movement:{...calibratedProfile.movement,baseSpeed:speed}};
    const exact = createRun(map,profile);
    assert.deepEqual(exact.head,{x:8,y:8});
    assert.deepEqual(exact.room.spawn,map.spawn);
    queueDirection(exact,'down',3/speed);
    advanceTo(exact,8);
    assert.equal(exact.result?.kind,'completed');
    assert.ok(traceAccuracy(exact.trace!) > 99.999);
    assert.ok(Math.abs(exact.result!.position.y-11) < 1e-8);
    assert.equal(exact.trace!.traveledPath.length,3);
    assert.deepEqual(exact.trace!.traveledPath.at(-1),exact.result?.position);
  }

  const early = createRun(map);
  queueDirection(early,'down',1.8);
  advanceTo(early,8);
  assert.equal(early.result?.kind,'completed');
  assert.ok(traceAccuracy(early.trace!)<98);
});

test('Tracer grades a shorter route on the final straight before it reaches the endpoint',()=>{
  const map = validateRoom({...openRoom(),mode:'tracer',trace:[
    {x:8,y:8},{x:12,y:8},{x:12,y:10},{x:11.8,y:10},{x:11.8,y:12},{x:12,y:12},{x:12,y:18},
  ]});
  const run = createRun(map);
  const speed = run.speed;
  queueDirection(run,'down',4/speed);
  advanceTo(run,13.99/speed);
  assert.equal(Boolean(run.result),false);
  const live = liveTraceAccuracy(run.trace!)!;
  assert.ok(live<99, 'the omitted bend should already count against the live score');
  advanceTo(run,15/speed);
  assert.equal(run.result?.kind,'completed');
  assert.ok(run.distanceTravelled<(run.trace!.target.length * run.trace!.spacing));
  assert.ok(Math.abs(traceAccuracy(run.trace!)-live)<1e-10,'entering the goal should preserve accuracy');
});

test('Tracer does not charge for aligned final travel after a longer approach',()=>{
  const map = validateRoom({...openRoom(),mode:'tracer',trace:[
    {x:8,y:8},{x:12,y:8},{x:12,y:12},{x:10,y:12},{x:10,y:22},
  ]});
  for (const overshoot of [.08,.27,.4]) {
    const run = createRun(map);
    const trace = run.trace!;
    const speed = run.speed;
    queueDirection(run,'down',(4+overshoot)/speed);
    queueDirection(run,'left',(8+overshoot)/speed);
    queueDirection(run,'down',(10+2*overshoot)/speed);

    advanceTo(run,((trace.target.length * trace.spacing)+2*overshoot)/speed-.1);
    const beforeGoal = liveTraceAccuracy(trace)!;
    advanceTo(run,23/speed);
    assert.equal(run.result?.kind,'completed');
    assert.ok(run.distanceTravelled>(trace.target.length * trace.spacing));
    assert.ok(Math.abs(traceAccuracy(trace)-beforeGoal)<.5,`Live ${beforeGoal}%, final ${traceAccuracy(trace)}%`);
    assert.ok(traceAccuracy(trace)<100,'the earlier turn error still lowers accuracy');
  }
});

test('Tracer live accuracy grades covered samples while final accuracy includes the full target',()=>{
  const map = validateRoom({...openRoom(),mode:'tracer',trace:[{x:8,y:8},{x:16,y:8}]});
  const run = createRun(map);
  const trace = run.trace!;
  assert.equal(liveTraceAccuracy(trace),null);

  advanceTo(run,1);
  assert.equal(liveTraceAccuracy(trace)?.toFixed(1),'100.0');
  assert.ok(traceAccuracy(trace)<32);

  queueDirection(run,'down',1.2);
  advanceTo(run,2.2);
  assert.ok(liveTraceAccuracy(trace)!<90);
  assert.ok(traceAccuracy(trace)<liveTraceAccuracy(trace)!);
});

test('Tracer difficulty changes both the full-credit band and falloff for parallel lines',()=>{
  const map = {...openRoom(),mode:'tracer' as const,trace:[{x:8,y:8},{x:16,y:8}]};
  const score = (offset:number, difficulty?:'easy'|'medium'|'hard'|'pro') => {
    const trace = createRun({...map,traceDifficulty:difficulty}).trace!;
    sampleTrace(trace,{x:8,y:8+offset},{x:12,y:8+offset},0,4);
    return {live:liveTraceAccuracy(trace)!,final:traceAccuracy(trace)};
  };
  assert.equal(score(.019).live,100);
  assert.equal(score(.019).final.toFixed(2),'66.67');
  assert.deepEqual(score(.035),score(.035,'medium'));
  assert.equal(score(.035).live.toFixed(2),'97.82');
  assert.equal(score(.035).final.toFixed(2),'65.21');
  assert.ok(score(.105,'medium').live>0);

  const cutoffs = [.145,.11,.045,.034];
  for (const [index,difficulty] of traceDifficulties.entries()) {
    assert.equal(score(0,difficulty).live,100);
    assert.deepEqual(score(cutoffs[index]+.001,difficulty),{live:0,final:0});
  }
  assert.deepEqual(traceDifficulties.map(difficulty=>score(.035,difficulty).live.toFixed(1)),
    ['100.0','97.8','44.7','0.0']);
  assert.equal(score(.015,'pro').live.toFixed(1),'76.1');
});

test('Tracer grades the first pass against its own leg beside a later parallel leg',()=>{
  const map = validateRoom({...openRoom(),mode:'tracer',trace:[
    {x:8,y:8},{x:14,y:8},{x:14,y:10},{x:9,y:10},{x:9,y:8.08},{x:13,y:8.08},
  ]});
  const trace = createRun(map).trace!;
  sampleTrace(trace,{x:8,y:8.05},{x:14,y:8.05},0,6);
  assert.equal(liveTraceAccuracy(trace)?.toFixed(2),'89.88');
  assert.ok(traceAccuracy(trace)<50);
});

test('Tracer scores multiple vertices crossed in one step the same as split steps',()=>{
  const map = validateRoom({...openRoom(),mode:'tracer',trace:[{x:8,y:8},{x:9,y:8},{x:10,y:8},{x:12,y:8}]});
  const combined = createRun(map).trace!;
  const split = createRun(map).trace!;
  sampleTrace(combined,{x:8,y:8.5},{x:12,y:8.5},0,4);
  for (let x=8;x<12;x+=.25) sampleTrace(split,{x,y:8.5},{x:x+.25,y:8.5},x-8,.25);
  assert.equal(combined.samplesTaken,combined.target.length);
  assert.ok(Math.abs(traceAccuracy(combined)-traceAccuracy(split))<1e-10);
});

test('Tracer retains the full route through a collision after the tail has passed earlier turns',()=>{
  const map = validateRoom({
    ...openRoom(), mode:'tracer', trace:[{x:8,y:8},{x:21,y:8}],
    obstacles:[{id:'wall',x:14,y:10,width:1,height:2,boostable:false}],
  });
  const run = createRun(map);
  queueDirection(run,'down',2);
  queueDirection(run,'right',4);
  advanceTo(run,7);
  assert.equal(run.result?.kind,'death');
  assert.equal(run.result?.detail,'wall');
  assert.deepEqual(run.trace?.traveledPath.map(({x,y})=>[+x.toFixed(8),+y.toFixed(8)]),
    [[8,8],[11,8],[11,11],[14,11]]);
  assert.deepEqual(run.trace?.traveledPath.at(-1),run.result?.position);
  assert.ok(run.body.every(point=>point.x>11));
});

test('Tracer continues past the target length and finishes on swept entry into the goal box',()=>{
  const map = validateRoom({...openRoom(),mode:'tracer',trace:[{x:8,y:8},{x:12,y:8}]});
  const run = createRun(map);
  const speed = run.speed;
  queueDirection(run,'down',2/speed);
  queueDirection(run,'right',5/speed);
  queueDirection(run,'up',8/speed);
  advanceTo(run,4);
  assert.ok(run.distanceTravelled > (run.trace!.target.length * run.trace!.spacing));
  assert.equal(Boolean(run.result),false);
  advanceTo(run,8);
  assert.equal(run.result?.kind,'completed');
  assert.ok(Math.abs(run.result!.position.x-13)<1e-8);
  assert.ok(Math.abs(run.result!.position.y-8.8)<1e-8);
  assert.ok(traceAccuracy(run.trace!)<40);
});

test('Tracer recovers after a mid-course detour on every difficulty',()=>{
  const room = {...openRoom(),mode:'tracer' as const,trace:[{x:8,y:8},{x:20,y:8}]};
  let previousFinal = 100;
  for (const traceDifficulty of traceDifficulties) {
    const trace = createRun({...room,traceDifficulty}).trace!;
    // Rejoin with the player and target midpoint samples out of phase.
    const detour = [{x:8,y:8},{x:10,y:8},{x:10,y:12.012},{x:11,y:12.012},{x:11,y:8}];
    let distance = 0;
    for (let index=1; index<detour.length; index++) {
      const from = detour[index-1], to = detour[index];
      const moved = Math.hypot(to.x-from.x,to.y-from.y);
      sampleTrace(trace,from,to,distance,moved);
      distance += moved;
    }
    const atRejoin = liveTraceAccuracy(trace)!;
    sampleTrace(trace,{x:11,y:8},{x:14,y:8},distance,3);
    const afterThreeUnits = liveTraceAccuracy(trace)!;
    sampleTrace(trace,{x:14,y:8},{x:19.99,y:8},distance+3,5.99);
    const beforeGoal = liveTraceAccuracy(trace)!;
    sampleTrace(trace,{x:19.99,y:8},{x:20,y:8},distance+8.99,.01);
    const final = traceAccuracy(trace);
    assert.ok(afterThreeUnits>atRejoin,traceDifficulty);
    assert.ok(beforeGoal>afterThreeUnits,traceDifficulty);
    assert.ok(Math.abs(final-beforeGoal)<.2,traceDifficulty);
    assert.ok(final>45 && final<76 && final<previousFinal,`${traceDifficulty}: ${final}%`);
    previousFinal = final;
  }
});

test('Tracer finishes on the custom end box and charges the skipped target tail',()=>{
  const goal = {x:10.9,y:10,width:.2,height:1};
  const map = validateRoom({...openRoom(),mode:'tracer',goal,trace:[{x:8,y:8},{x:16,y:8}]});
  assert.deepEqual(validateRoom(JSON.parse(roomJSON(map))).goal,goal);
  const run = createRun(map);
  queueDirection(run,'down',3/run.speed);
  advanceTo(run,10);
  assert.equal(run.result?.kind,'completed');
  assert.ok(Math.abs(run.head.y-goal.y)<1e-8);
  assert.ok(traceAccuracy(run.trace!)<55);
});

test('trace recording stays anchored at the shared spawn and stores every corner',()=>{
  const draft = validateRoom({...openRoom(),mode:'tracer',countdown:7,trace:[{x:7,y:10},{x:8,y:10}]});
  const run = createTraceRecording(draft);
  assert.equal(run.room.countdown,3);
  assert.equal(draft.countdown,7);
  queueDirection(run,'down',2);
  queueDirection(run,'right',4);
  advanceTo(run,6);
  assert.equal(Boolean(run.result),false);
  endTraceRecording(run,7.5);
  assert.equal(run.result?.kind,'completed');
  assert.ok(Math.abs(run.time-7.5)<1e-8);
  assert.deepEqual(run.recordedPath?.map(({x,y})=>[+x.toFixed(8),+y.toFixed(8)]),
    [[5,10],[8,10],[8,13],[13.25,13]]);
  assert.deepEqual(run.body.at(-1),{x:draft.spawn.x,y:draft.spawn.y});
  assert.ok(Math.abs(run.bodyState.visualLength-run.distanceTravelled)<1e-8);
  assert.ok(run.bodyState.visualLength>run.bodyState.targetLength);
  assert.deepEqual(draft.trace,[{x:7,y:10},{x:8,y:10}]);
  const replay = validateRoom({...draft,trace:run.recordedPath});
  const attempt = createRun(replay);
  queueDirection(attempt,'down',2);
  queueDirection(attempt,'right',4);
  advanceTo(attempt,8);
  assert.equal(attempt.result?.kind,'completed');
  assert.ok(traceAccuracy(attempt.trace!) > 99.99);
});

test('recorded routes remain collidable past the normal body length', () => {
  const map = openRoom();
  const recording = createTraceRecording(map);
  const normal = createRun(map);
  for (const run of [recording,normal]) {
    queueDirection(run,'down',1);
    queueDirection(run,'left',2);
    queueDirection(run,'up',2.8);
    advanceTo(run,4.5);
  }
  assert.equal(recording.result?.detail,'self');
  assert.ok(Math.abs(recording.head.y-10)<1e-10);
  assert.deepEqual(recording.recordedPath?.at(-1),recording.head);
  assert.deepEqual(recording.body.at(-1),{x:5,y:10});
  assert.equal(normal.result,null);
  assert.ok(normal.head.y<10);
});

test('a recording that hits a wall stays ended and retry starts with a clean path',()=>{
  const draft = {...openRoom(),arena:{width:10,height:20}};
  const run = createTraceRecording(draft);
  endTraceRecording(run,8);
  assert.equal(run.result?.kind,'death');
  assert.deepEqual(run.recordedPath,[{x:5,y:10},{x:10,y:10}]);
  endTraceRecording(run,10);
  assert.equal(run.result?.kind,'death');
  const retry = createTraceRecording(run.room);
  assert.equal(retry.room.countdown,3);
  assert.deepEqual(retry.recordedPath,[{x:5,y:10}]);
  assert.equal(retry.result,null);
});

test('trace vertices snap cardinally and edits preserve connected leg orientations', () => {
  const points = [{x:2,y:3},{x:8,y:3},{x:8,y:9},{x:4,y:9}];
  assert.deepEqual(snapTracePoint(points[0],{x:7,y:5}),{x:7,y:3});
  assert.deepEqual(snapTracePoint(points[0],{x:3,y:7}),{x:2,y:7});
  assert.deepEqual(moveTraceCorner(points,1,{x:9,y:4}),[{x:2,y:4},{x:9,y:4},{x:9,y:9},{x:4,y:9}]);
  assert.throws(()=>validateRoom({...openRoom(),mode:'tracer',trace:[{x:2,y:2},{x:4,y:4}]}),/horizontal or vertical/);
});

test('moving the Tracer spawn updates the playable start and keeps its heading', () => {
  const trace = [{x:3,y:5},{x:12,y:5},{x:12,y:9},{x:18,y:9}];
  const room = {...newRoom(),mode:'tracer' as const,trace};
  const moved = moveTraceStart(trace,{x:4,y:6},room);
  assert.deepEqual(moved,[{x:4,y:6},{x:12,y:6},{x:12,y:9},{x:18,y:9}]);

  const saved = validateRoom(JSON.parse(roomJSON({...room,trace:moved})));
  const run = createRun(saved);
  assert.deepEqual(run.head,{x:4,y:6});
  assert.equal(run.direction,'right');
  assert.deepEqual(saved.spawn,room.spawn);
  assert.equal(moveTraceStart(trace,{x:12,y:5},room),trace);
  assert.equal(moveTraceStart(trace,{x:15,y:6},room),trace);
});

test('ranged hotspots sample once per phase and resample durations for each cycle', () => {
  const spot:Hotspot = {id:'ranges',x:8,y:10,radius:1,start:{min:1,max:3},
    warning:{min:1,max:2},active:{min:1,max:3},repeat:{min:.5,max:1.5}};
  const samples = [.5,.25,.5,.75,.75,0,.25];
  const schedule = createHotspotSchedule(spot,()=>samples.shift()!);
  assert.equal(schedule.start,2);
  assert.deepEqual(hotspotPhase(schedule,2.625),{kind:'warning',progress:.5,next:3.25});
  assert.equal(hotspotPhase(schedule,3.25).kind,'active');
  assert.deepEqual(hotspotPhase(schedule,5.25),{kind:'idle',progress:0,next:6.5});
  advanceHotspotSchedule(schedule,6.49);
  assert.equal(schedule.start,2);
  assert.equal(samples.length,3);
  advanceHotspotSchedule(schedule,6.5);
  assert.equal(schedule.start,6.5);
  assert.equal(schedule.warning,1.75);
  assert.equal(schedule.end,9.25);
  assert.equal(schedule.repeatAt,10);
  assert.equal(samples.length,0);
});

test('zero respawn delay begins the next warning when lethality ends',()=>{
  const schedule = createHotspotSchedule({id:'zero',x:8,y:10,radius:1,start:1,warning:.5,active:.5,repeat:0});
  assert.equal(hotspotPhase(schedule,1.99).kind,'active');
  advanceHotspotSchedule(schedule,2);
  assert.deepEqual(hotspotPhase(schedule,2),{kind:'warning',progress:0,next:2.5});
});

test('Survival hits at activation if the head is inside the warning bloom', () => {
  const spot:Hotspot = {id:'test',x:8,y:10,radius:1,start:1,warning:1,active:2,repeat:6};
  const schedule = createHotspotSchedule(spot);
  assert.deepEqual(hotspotPhase(schedule,1.5),{kind:'warning',progress:.5,next:2});
  assert.equal(hotspotPhase(schedule,2).kind,'active');
  assert.equal(hotspotPhase(schedule,4).kind,'idle');
  advanceHotspotSchedule(schedule,10);
  assert.equal(hotspotPhase(schedule,10).kind,'warning');

  const map = validateRoom({...openRoom(),mode:'survival',hotspots:[spot]});
  assert.deepEqual(validateRoom(JSON.parse(roomJSON(map))),map);
  const run = createRun(map);
  advanceTo(run,1.99);
  assert.equal(Boolean(run.result),false);
  advanceTo(run,2);
  assert.equal(run.result?.detail,'hotspot');
  assert.ok(Math.abs(run.time-2)<1e-9);
});

test('active hotspots use swept head contact and ignore an overlapping body', () => {
  const spot:Hotspot = {id:'test',x:8,y:10,radius:1,start:0,warning:.1,active:5};
  const map = {...openRoom(),mode:'survival' as const,hotspots:[spot]};
  const run = createRun(map);
  advanceTo(run,2);
  assert.equal(run.result?.detail,'hotspot');
  assert.ok(Math.abs(run.result!.position.x-7)<1e-8);
  const tailOnly = createRun({...map,hotspots:[{...spot,x:4}]});
  advanceTo(tailOnly,1);
  assert.equal(tailOnly.result,null);
});

test('an active square hotspot collides near its corner beyond the old circular edge',()=>{
  const spot:Hotspot = {id:'corner',x:8,y:10.9,radius:1,start:0,warning:.1,active:5};
  const run = createRun({...openRoom(),mode:'survival',hotspots:[spot]});
  advanceTo(run,2);
  assert.equal(run.result?.detail,'hotspot');
  assert.ok(Math.abs(run.result!.position.x-7)<1e-8);
});
