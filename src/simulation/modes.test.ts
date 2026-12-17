import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultConfig, modeFor, newRoom, roomJSON, validateRoom, type Hotspot } from '../domain/model.ts';
import { moveTraceCorner, snapTracePoint } from '../editor/trace-path.ts';
import { dalraeProfile } from '../physics/dalrae-profile.ts';
import { advanceTo, endTraceRecording, queueDirection } from './engine.ts';
import { createRunWithoutJitter as createRun, createTraceRecordingWithoutJitter as createTraceRecording } from './run-test-fixtures.ts';
import { hotspotPhase, liveTraceAccuracy, matchTraceMovement, traceAccuracy } from './modes.ts';

function openRoom() {
  return {...newRoom(), obstacles:[], spawn:{x:5,y:10,direction:'right' as const}};
}

test('new maps are Freestyle and old goal maps stay Navigation', () => {
  const map = openRoom();
  const goal = {x:6,y:9,width:1,height:2};
  assert.equal(modeFor(map),'freestyle');
  const oldMap = validateRoom({...map,goal});
  assert.equal(modeFor(oldMap),'navigation');
  const navigation = createRun(oldMap,defaultConfig);
  advanceTo(navigation,2);
  assert.equal(navigation.result?.kind,'completed');

  const freestyle = createRun(validateRoom({...map,goal,mode:'freestyle'}),defaultConfig);
  advanceTo(freestyle,2);
  assert.equal(freestyle.result,null);
});

test('Tracer matches the same ordered route at different speeds and penalizes an early turn', () => {
  const map = validateRoom({...openRoom(), mode:'tracer', trace:[{x:8,y:8},{x:11,y:8},{x:11,y:11}]});
  assert.deepEqual(validateRoom(JSON.parse(roomJSON(map))),map);
  assert.deepEqual(map.spawn,openRoom().spawn);
  for (const speed of [1.5,3]) {
    const profile = {...dalraeProfile, food:undefined, movement:{...dalraeProfile.movement,baseSpeed:speed}};
    const exact = createRun(map,defaultConfig,profile);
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

  const early = createRun(map,defaultConfig);
  queueDirection(early,'down',1.8);
  advanceTo(early,3.799);
  assert.equal(Boolean(early.result),false);
  const accuracyAtApproach = liveTraceAccuracy(early.trace!);
  advanceTo(early,8);
  assert.equal(early.result?.kind,'completed');
  const expected = 100*(2.7 + 3*(1-(.2/.9)**2))/6;
  assert.equal(traceAccuracy(early.trace!).toFixed(2),expected.toFixed(2));
  assert.ok(Math.abs(traceAccuracy(early.trace!)-accuracyAtApproach!)<.01);
});

test('Tracer live accuracy grades covered samples while final accuracy includes the full target',()=>{
  const map = validateRoom({...openRoom(),mode:'tracer',trace:[{x:8,y:8},{x:16,y:8}]});
  const run = createRun(map,defaultConfig);
  const trace = run.trace!;
  assert.equal(liveTraceAccuracy(trace),null);

  advanceTo(run,1);
  assert.equal(liveTraceAccuracy(trace)?.toFixed(1),'100.0');
  assert.ok(traceAccuracy(trace)<25);

  queueDirection(run,'down',1.2);
  advanceTo(run,2.2);
  assert.ok(liveTraceAccuracy(trace)!<90);
  assert.ok(traceAccuracy(trace)<liveTraceAccuracy(trace)!);
});

test('Tracer difficulty changes the full-credit band for parallel lines and shares the one-unit cutoff',()=>{
  const map = {...openRoom(),mode:'tracer' as const,trace:[{x:8,y:8},{x:16,y:8}]};
  const score = (offset:number, difficulty?:'easy'|'medium'|'hard'|'pro') => {
    const trace = createRun({...map,traceDifficulty:difficulty},defaultConfig).trace!;
    matchTraceMovement(trace,{x:8,y:8+offset},{x:12,y:8+offset});
    return {live:liveTraceAccuracy(trace)!,final:traceAccuracy(trace)};
  };
  assert.deepEqual(score(.10),{live:100,final:50});
  assert.deepEqual(score(.25),score(.25,'medium'));
  assert.equal(score(.25).live.toFixed(2),'97.22');
  assert.equal(score(.25).final.toFixed(2),'48.61');

  const difficulties = ['easy','medium','hard','pro'] as const;
  const [easy,medium,hard,pro] = difficulties.map(difficulty=>score(.20,difficulty).live);
  assert.equal(easy,100);
  assert.ok(easy>medium && medium>hard && hard>pro);
  for (const difficulty of difficulties) assert.deepEqual(score(1,difficulty),{live:0,final:0});
});

test('Tracer restores full credit after a late turn rejoins the target',()=>{
  const map = validateRoom({...openRoom(),mode:'tracer',trace:[{x:8,y:8},{x:12,y:8},{x:12,y:12},{x:20,y:12}]});
  const run = createRun(map,defaultConfig);
  const trace = run.trace!;
  const rejoinTime = 9.5/run.speed;
  queueDirection(run,'down',5.5/run.speed);
  queueDirection(run,'right',rejoinTime);
  advanceTo(run,rejoinTime);
  assert.equal(trace.earnedLength.toFixed(2),'4.00');
  assert.equal(trace.unmatchedLength.toFixed(2),'5.50');
  advanceTo(run,20);
  assert.equal(run.result?.kind,'completed');
  assert.equal(trace.earnedLength.toFixed(2),'10.50');
  assert.equal(trace.unmatchedLength.toFixed(2),'5.50');
  assert.equal(traceAccuracy(trace).toFixed(2),(100*10.5/21.5).toFixed(2));
  assert.equal(traceAccuracy(trace).toFixed(2),liveTraceAccuracy(trace)?.toFixed(2));
});

test('Tracer cannot recover skipped credit by revisiting an older segment',()=>{
  const map = validateRoom({...openRoom(),mode:'tracer',trace:[{x:8,y:8},{x:12,y:8},{x:12,y:12},{x:18,y:12}]});
  const trace = createRun(map,defaultConfig).trace!;
  const path = [{x:8,y:8},{x:10,y:8},{x:10,y:12},{x:14,y:12},{x:14,y:8},{x:8,y:8},{x:12,y:8}];
  for (let i=1;i<path.length;i++) matchTraceMovement(trace,path[i-1],path[i]);
  assert.equal(trace.earnedLength,4);
  assert.equal(trace.targetProgress,10);
  assert.equal(traceAccuracy(trace),100*4/(14+20));
});

test('Tracer scores multiple vertices crossed in one step the same as split steps',()=>{
  const map = validateRoom({...openRoom(),mode:'tracer',trace:[{x:8,y:8},{x:9,y:8},{x:10,y:8},{x:12,y:8}]});
  const combined = createRun(map,defaultConfig).trace!;
  const split = createRun(map,defaultConfig).trace!;
  matchTraceMovement(combined,{x:8,y:8.5},{x:12,y:8.5});
  for (let x=8;x<12;x+=.25) matchTraceMovement(split,{x,y:8.5},{x:x+.25,y:8.5});
  assert.equal(combined.targetProgress,4);
  assert.equal(combined.unmatchedLength,0);
  assert.ok(Math.abs(traceAccuracy(combined)-traceAccuracy(split))<1e-10);
});

test('Tracer retains the full route through a collision after the tail has passed earlier turns',()=>{
  const map = validateRoom({
    ...openRoom(), mode:'tracer', trace:[{x:8,y:8},{x:21,y:8}],
    obstacles:[{id:'wall',x:14,y:10,width:1,height:2,boostable:false}],
  });
  const run = createRun(map,defaultConfig);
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
  const run = createRun(map,defaultConfig);
  const speed = run.speed;
  queueDirection(run,'down',2/speed);
  queueDirection(run,'right',5/speed);
  queueDirection(run,'up',8/speed);
  advanceTo(run,4);
  assert.ok(run.distanceTravelled > run.trace!.length);
  assert.equal(Boolean(run.result),false);
  const accuracyAfterTargetLength = liveTraceAccuracy(run.trace!)!;
  advanceTo(run,5);
  assert.ok(liveTraceAccuracy(run.trace!)!<accuracyAfterTargetLength);
  advanceTo(run,10.19/speed);
  const beforeEntry = liveTraceAccuracy(run.trace!)!;
  advanceTo(run,8);
  assert.equal(run.result?.kind,'completed');
  assert.ok(Math.abs(run.result!.position.x-13)<1e-8);
  assert.ok(Math.abs(run.result!.position.y-8.8)<1e-8);
  assert.ok(Math.abs(liveTraceAccuracy(run.trace!)!-beforeEntry)<.1);
  assert.ok(traceAccuracy(run.trace!)<liveTraceAccuracy(run.trace!)!);
});

test('trace recording uses the shared spawn and stores executed corners after the tail passes them',()=>{
  const draft = validateRoom({...openRoom(),mode:'tracer',trace:[{x:7,y:10},{x:8,y:10}]});
  const run = createTraceRecording(draft,defaultConfig);
  queueDirection(run,'down',2);
  queueDirection(run,'right',4);
  advanceTo(run,6);
  assert.equal(Boolean(run.result),false);
  endTraceRecording(run,7.5);
  assert.equal(run.result?.kind,'completed');
  assert.ok(Math.abs(run.time-7.5)<1e-8);
  assert.deepEqual(run.recordedPath?.map(({x,y})=>[+x.toFixed(8),+y.toFixed(8)]),
    [[5,10],[8,10],[8,13],[13.25,13]]);
  assert.ok(run.body.every(point=>point.x>8));
  assert.deepEqual(draft.trace,[{x:7,y:10},{x:8,y:10}]);
  const replay = validateRoom({...draft,trace:run.recordedPath});
  const attempt = createRun(replay,defaultConfig);
  queueDirection(attempt,'down',2);
  queueDirection(attempt,'right',4);
  advanceTo(attempt,8);
  assert.equal(attempt.result?.kind,'completed');
  assert.ok(traceAccuracy(attempt.trace!) > 99.99);
});

test('a recording that hits a wall stays ended and retry starts with a clean path',()=>{
  const draft = {...openRoom(),arena:{width:10,height:20}};
  const run = createTraceRecording(draft,defaultConfig);
  endTraceRecording(run,8);
  assert.equal(run.result?.kind,'death');
  assert.deepEqual(run.recordedPath,[{x:5,y:10},{x:10,y:10}]);
  endTraceRecording(run,10);
  assert.equal(run.result?.kind,'death');
  const retry = createTraceRecording(run.room,run.config);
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

test('Survival hits at activation if the head is inside the warning bloom', () => {
  const spot:Hotspot = {id:'test',x:8,y:10,radius:1,start:1,warning:1,active:2,repeat:6};
  assert.deepEqual(hotspotPhase(spot,1.5),{kind:'warning',progress:.5,next:2});
  assert.equal(hotspotPhase(spot,2).kind,'active');
  assert.equal(hotspotPhase(spot,4).kind,'idle');
  assert.equal(hotspotPhase(spot,7).kind,'warning');

  const map = validateRoom({...openRoom(),mode:'survival',hotspots:[spot]});
  assert.deepEqual(validateRoom(JSON.parse(roomJSON(map))),map);
  const run = createRun(map,defaultConfig);
  advanceTo(run,1.99);
  assert.equal(Boolean(run.result),false);
  advanceTo(run,2);
  assert.equal(run.result?.detail,'hotspot');
  assert.ok(Math.abs(run.time-2)<1e-9);
});

test('active hotspots use swept head contact and ignore an overlapping body', () => {
  const spot:Hotspot = {id:'test',x:8,y:10,radius:1,start:0,warning:.1,active:5};
  const map = {...openRoom(),mode:'survival' as const,hotspots:[spot]};
  const run = createRun(map,defaultConfig);
  advanceTo(run,2);
  assert.equal(run.result?.detail,'hotspot');
  assert.ok(Math.abs(run.result!.position.x-7)<1e-8);
  const tailOnly = createRun({...map,hotspots:[{...spot,x:4}]},defaultConfig);
  advanceTo(tailOnly,1);
  assert.equal(tailOnly.result,null);
});

test('an active square hotspot collides near its corner beyond the old circular edge',()=>{
  const spot:Hotspot = {id:'corner',x:8,y:10.9,radius:1,start:0,warning:.1,active:5};
  const run = createRun({...openRoom(),mode:'survival',hotspots:[spot]},defaultConfig);
  advanceTo(run,2);
  assert.equal(run.result?.detail,'hotspot');
  assert.ok(Math.abs(run.result!.position.x-7)<1e-8);
});
