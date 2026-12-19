import test from 'node:test';
import assert from 'node:assert/strict';
import { newRoom, validateRoom } from '../domain/model.ts';
import { advanceTo, createRun, createTraceRecording, endTraceRecording } from '../simulation/engine.ts';
import { bestAfterRun, readPersonalBest, sameCourse } from './personal-best.ts';
import { traceScoringVersion } from '../simulation/trace-scoring.ts';

const room = {...newRoom(),obstacles:[]};

test('each mode records its own result and keeps the better attempt',()=>{
  const survival = createRun({...room,mode:'survival'});
  assert.equal(bestAfterRun(undefined,survival),undefined);
  advanceTo(survival,30);
  const survivalBest = bestAfterRun(undefined,survival);
  assert.deepEqual(survivalBest,{mode:'survival',seconds:survival.result?.elapsed});
  const shorter = createRun({...room,mode:'survival',arena:{width:15,height:28}});
  advanceTo(shorter,30);
  assert.equal(bestAfterRun(survivalBest,shorter),survivalBest);

  const tracer = createRun({...room,mode:'tracer',trace:[{x:5,y:14},{x:8,y:14}]});
  advanceTo(tracer,3);
  const traceBest = bestAfterRun(undefined,tracer);
  assert.equal(traceBest?.mode,'tracer');
  assert.ok(traceBest.accuracy>99.99);
  const crash = createRun({...room,mode:'tracer',trace:[{x:5,y:14},{x:8,y:14},{x:8,y:16}]});
  advanceTo(crash,30);
  assert.equal(crash.result?.kind,'death');
  const legacyBest = {mode:'tracer',accuracy:100} as const;
  assert.deepEqual(readPersonalBest(legacyBest,'tracer'),legacyBest);
  const crashBest = bestAfterRun(legacyBest,crash);
  assert.equal(crashBest?.mode,'tracer');
  assert.equal(crashBest.scoringVersion,traceScoringVersion());
  assert.ok(crashBest.accuracy<legacyBest.accuracy);
  assert.deepEqual(readPersonalBest(crashBest,'tracer'),crashBest);
  assert.equal(bestAfterRun(traceBest,crash),traceBest);

  const missed = createRun({...room,goal:{x:7,y:18,width:2,height:2}});
  advanceTo(missed,30);
  assert.equal(bestAfterRun(undefined,missed),undefined);
  const verified = createRun({...room,goal:{x:7,y:13,width:2,height:2}});
  advanceTo(verified,3);
  assert.deepEqual(bestAfterRun(undefined,verified),{mode:'navigation'});

  const freestyle = createRun(room);
  advanceTo(freestyle,30);
  assert.equal(bestAfterRun(undefined,freestyle),undefined);
  const recording = createTraceRecording(room);
  endTraceRecording(recording,1);
  assert.equal(bestAfterRun(undefined,recording),undefined);
});

test('verification survives changes to map text and countdown',()=>{
  const map = validateRoom({...room,goal:{x:7,y:13,width:2,height:2}});
  assert.ok(sameCourse(map,validateRoom({...map,name:'Renamed',description:'Stay clear of the walls.',countdown:2,mode:'navigation'})));
  assert.equal(sameCourse(map,validateRoom({...map,startingScore:500})),false);
  assert.equal(sameCourse(map,validateRoom({...map,latencyMs:50})),false);
  assert.equal(sameCourse(map,validateRoom({...map,speedMultiplier:.75})),false);
  assert.equal(sameCourse(map,validateRoom({...map,goal:{...map.goal!,x:8}})),false);
  assert.equal(sameCourse(map,validateRoom({...map,mode:'freestyle'})),false);
});

test('changing Tracer difficulty defines a new course for personal bests',()=>{
  const legacy = {...room,mode:'tracer' as const,trace:[{x:5,y:14},{x:8,y:14}]};
  assert.ok(sameCourse(legacy,validateRoom(legacy)));
  assert.equal(sameCourse(legacy,validateRoom({...legacy,traceDifficulty:'hard'})),false);
});

test('the Medium retune only changes record comparisons for Medium',()=>{
  const best = {mode:'tracer',accuracy:99,scoringVersion:7} as const;
  const map = {...room,mode:'tracer' as const,trace:[{x:5,y:14},{x:8,y:14},{x:8,y:16}]};
  const medium = createRun(map);
  const hard = createRun({...map,traceDifficulty:'hard'});
  advanceTo(medium,30);
  advanceTo(hard,30);
  const updated = bestAfterRun(best,medium);
  assert.equal(updated?.mode==='tracer' && updated.scoringVersion,8);
  assert.equal(bestAfterRun(best,hard),best);
});

test('object colors and player layer preserve personal bests',()=>{
  const map = validateRoom({...newRoom(),mode:'navigation',goal:{x:7,y:13,width:2,height:2}});
  const styled = validateRoom({...map,playerLayer:'below',
    obstacles:map.obstacles.map(obstacle=>({...obstacle,color:'#112233',borderColor:'#abcdef'}))});
  assert.ok(sameCourse(map,styled));
});
