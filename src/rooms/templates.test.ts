import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultConfig, directionBetween, physicsProfileIds } from '../domain/model.ts';
import { dalraeProfile } from '../physics/dalrae-profile.ts';
import { advanceTo, queueDirection } from '../simulation/engine.ts';
import { createRunWithoutJitter as createRun } from '../simulation/run-test-fixtures.ts';
import { hotspotPhase, traceAccuracy } from '../simulation/modes.ts';
import { loadRooms, makeStored } from './repository.ts';
import { mapTemplates, modePracticeMaps } from './templates.ts';

function practice(name: string) {
  const template = mapTemplates.find(item=>item.definition.name===name);
  assert.ok(template);
  const map = makeStored(template.definition);
  return createRun(map.definition,map.local.config);
}

test('a fresh library includes both mode practice maps and all earlier starter maps', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null}});
  try {
    const maps = loadRooms();
    assert.deepEqual(maps.map(map=>map.definition.name),
      [...mapTemplates,...modePracticeMaps].map(map=>map.definition.name));
    for (const map of maps) {
      const run = createRun(map.definition,defaultConfig);
      advanceTo(run,.5);
      assert.equal(run.result,null,map.definition.name);
    }
  } finally {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete (globalThis as {localStorage?:Storage}).localStorage;
  }
});

test('the Tracer practice map can be followed through every switchback', () => {
  const map = modePracticeMaps[0].definition;
  const run = createRun(map,defaultConfig);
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
    const phase = hotspotPhase(spot,4.8);
    assert.equal(phase.kind,'warning');
    return phase.progress;
  });
  assert.equal(new Set(fills).size,3);
  assert.ok(Math.max(Math.abs(north.x-east.x),Math.abs(north.y-east.y)) < north.radius*fills[0]+east.radius*fills[1]);
  const straight = createRun(map,defaultConfig);
  advanceTo(straight,4);
  assert.equal(Boolean(straight.result),false);
  advanceTo(straight,7);
  assert.equal(straight.result?.detail,'hotspot');
  const escape = createRun(map,defaultConfig);
  queueDirection(escape,'up',2);
  queueDirection(escape,'right',6);
  advanceTo(escape,10);
  assert.equal(escape.result,null);
});

test('boost straight gives room to accelerate and then decay beyond the wall', () => {
  for (const physicsProfile of physicsProfileIds) {
    const run = createRun(practice('Boost straight').room,{...defaultConfig,physicsProfile});
    advanceTo(run,12);
    assert.equal(run.activeBoost?.id,'boost-wall');
    assert.ok(run.speed > 2);
    while (run.activeBoost && !run.result) advanceTo(run,run.time+.1);
    const leftWallAt = run.time;
    advanceTo(run,leftWallAt+2);
    assert.equal(run.result,null);
    const speed = run.speed;
    assert.ok(speed > dalraeProfile.movement.baseSpeed);
    advanceTo(run,leftWallAt+3);
    assert.equal(run.result,null);
    assert.ok(run.speed < speed);
  }
});

test('food trail awards score, grows the body, and activates the food combo', () => {
  const run = practice('Food trail');
  advanceTo(run,9);
  assert.equal(run.result,null);
  assert.ok(run.bodyState.score >= 60);
  assert.ok(run.speed > dalraeProfile.movement.baseSpeed);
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
