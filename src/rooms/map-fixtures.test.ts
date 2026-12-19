import test from 'node:test';
import assert from 'node:assert/strict';
import { directionBetween } from '../domain/model.ts';
import { calibratedProfile, foodPickupRules } from '../physics/calibrated-profile.ts';
import { advanceTo, queueDirection } from '../simulation/engine.ts';
import { createRunWithoutJitter as createRun } from '../simulation/run-test-fixtures.ts';
import { createHotspotSchedule, hotspotPhase } from '../simulation/modes.ts';
import { traceAccuracy } from '../simulation/trace-scoring.ts';
import { loadLibrary, makeStored } from './repository.ts';
import { mapTemplates, modePracticeMaps } from './map-fixtures.ts';

function practice(name: string) {
  const template = mapTemplates.find(item=>item.definition.name===name);
  assert.ok(template);
  const map = makeStored(template.definition);
  return createRun(map.definition);
}

test('a fresh library starts empty', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null}});
  try {
    assert.deepEqual(loadLibrary().rooms,[]);
  } finally {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete (globalThis as {localStorage?:Storage}).localStorage;
  }
});

test('the Tracer practice map can be followed through every switchback', () => {
  const map = modePracticeMaps[0].definition;
  const run = createRun(map);
  let time = 0;
  for (let i=1; i<map.trace.length-1; i++) {
    const [previous,corner,next] = map.trace.slice(i-1,i+2);
    time += Math.hypot(corner.x-previous.x,corner.y-previous.y) / run.speed;
    queueDirection(run,directionBetween(corner,next),time);
  }
  advanceTo(run,20);
  assert.equal(run.result?.kind,'completed');
  assert.ok(traceAccuracy(run.trace!) > 99.99);
});

test('the Survival practice map shows staggered overlapping warnings and allows escape', () => {
  const map = modePracticeMaps[1].definition;
  const [north,east,south] = map.hotspots;
  const fills = [north,east,south].map(spot=>{
    const phase = hotspotPhase(createHotspotSchedule(spot),4.8);
    assert.equal(phase.kind,'warning');
    return phase.progress;
  });
  assert.equal(new Set(fills).size,3);
  assert.ok(Math.max(Math.abs(north.x-east.x),Math.abs(north.y-east.y)) < north.radius*fills[0]+east.radius*fills[1]);
  const straight = createRun(map);
  advanceTo(straight,4);
  assert.equal(Boolean(straight.result),false);
  advanceTo(straight,7);
  assert.equal(straight.result?.detail,'hotspot');
  const escape = createRun(map);
  queueDirection(escape,'up',2);
  queueDirection(escape,'right',6);
  advanceTo(escape,10);
  assert.equal(escape.result,null);
});

test('boost straight gives room to accelerate and then decay beyond the wall', () => {
  const run = practice('Boost straight');
  advanceTo(run,12);
  assert.equal(run.activeBoost?.id,'boost-wall');
  assert.ok(run.speed > 2);
  while (run.activeBoost && !run.result) advanceTo(run,run.time+.1);
  const leftWallAt = run.time;
  advanceTo(run,leftWallAt+2);
  assert.equal(run.result,null);
  const speed = run.speed;
  assert.ok(speed > calibratedProfile.movement.baseSpeed);
  advanceTo(run,leftWallAt+3);
  assert.equal(run.result,null);
  assert.ok(run.speed < speed);
});

test('the saved food trail is inert in play and still exercises eating with food rules enabled', () => {
  const paused = practice('Food trail');
  advanceTo(paused,9);
  assert.equal(paused.bodyState.score,0);
  assert.equal(paused.speed,calibratedProfile.movement.baseSpeed);
  assert.ok(paused.room.food?.length);

  const run = createRun(paused.room,{...calibratedProfile,food:foodPickupRules});
  advanceTo(run,9);
  assert.equal(run.result,null);
  assert.ok(run.bodyState.score >= 60);
  assert.ok(run.speed > calibratedProfile.movement.baseSpeed);
  assert.ok(run.bodyState.visualLength > 2);
});

test('all three clearance gates can be traversed to the goal', () => {
  const run = practice('Clearance gates');
  queueDirection(run,'down',8);
  queueDirection(run,'right',8+4/1.5);
  queueDirection(run,'up',8+16/1.5);
  queueDirection(run,'right',8+20/1.5);
  advanceTo(run,32);
  assert.equal(run.result?.kind,'completed');
  assert.deepEqual(run.result?.position,{x:42,y:10});
});
