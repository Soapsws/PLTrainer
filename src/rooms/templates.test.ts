import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultConfig } from '../domain/model.ts';
import { defaultProfile } from '../physics/profile.ts';
import { advanceTo, createRun, queueDirection } from '../simulation/engine.ts';
import { loadRooms, makeStored } from './repository.ts';
import { mapTemplates } from './templates.ts';

function practice(name: string) {
  const template = mapTemplates.find(item=>item.definition.name===name);
  assert.ok(template);
  const map = makeStored(template.definition);
  return createRun(map.definition,map.local.config);
}

test('a fresh library includes five starter maps that begin safely', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null}});
  try {
    const maps = loadRooms();
    assert.deepEqual(maps.map(map=>map.definition.name),mapTemplates.map(template=>template.definition.name));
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

test('boost straight gives room to accelerate and then decay beyond the wall', () => {
  const run = practice('Boost straight');
  advanceTo(run,12);
  assert.equal(run.activeBoost?.id,'boost-wall');
  assert.ok(run.speed > 2);
  advanceTo(run,29);
  assert.equal(run.result,null);
  assert.equal(run.activeBoost,null);
  const speed = run.speed;
  assert.ok(speed > defaultProfile.movement.baseSpeed);
  advanceTo(run,30);
  assert.ok(run.speed < speed);
});

test('food trail awards score, grows the body, and activates the food combo', () => {
  const run = practice('Food trail');
  advanceTo(run,9);
  assert.equal(run.result,null);
  assert.ok(run.referenceTick.score >= 60);
  assert.ok(run.speed > defaultProfile.movement.baseSpeed);
  assert.ok(run.referenceTick.visualLength > 2);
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
