import assert from 'node:assert/strict';
import test from 'node:test';
import { roomJSON, validateRoom } from '../domain/model.ts';
import practice from '../rooms/prebuilt/defensive-looper-practice.json' with {type:'json'};
import { advanceTo, beginFreestyleSession, createRun, requestFreestyleRespawn } from './engine.ts';

test('the 4,000-point looper grows normally, holds a stepped inside lane, and expands in a continuous session',()=>{
  const map = validateRoom(practice);
  assert.equal(validateRoom(JSON.parse(roomJSON(map))).bots?.[0].type,'defensive-looper');
  const run = createRun(map,undefined,()=>0);
  beginFreestyleSession(run);
  const slot = run.passiveTargets![0];
  const bot = slot.snake;
  assert.equal(bot.bodyState.targetLength,122);
  assert.equal(bot.bodyState.visualLength,0);

  advanceTo(run,50);
  assert.equal(bot.result,null);
  assert.ok(bot.body.length>5);
  assert.ok(bot.bodyState.visualLength>0 && bot.bodyState.visualLength<122);
  assert.ok(slot.looper?.course && slot.looper.course.inset>0);

  advanceTo(run,100);
  assert.ok(run.result);
  assert.equal(bot.bodyState.visualLength,122);
  const heldLane = slot.looper!.course!.inset;
  requestFreestyleRespawn(run);
  advanceTo(run,100.1);
  assert.equal(run.result,null);
  assert.equal(slot.snake,bot);
  assert.equal(slot.looper!.course!.inset,heldLane);

  advanceTo(run,150);
  assert.equal(slot.snake,bot);
  assert.equal(bot.result,null);
  assert.ok(slot.looper!.course!.inset<heldLane);
});

test('a pursuer crossing the planned lane causes the looper to turn away under the shared physics',()=>{
  const map = validateRoom({...practice,spawn:{x:33,y:23,direction:'up'}});
  const run = createRun(map,undefined,()=>0);
  beginFreestyleSession(run);
  const slot = run.passiveTargets![0];
  const bot = slot.snake;
  advanceTo(run,8);
  assert.ok(slot.looper?.course);
  assert.equal(bot.direction,'right');

  advanceTo(run,12);
  assert.equal(bot.result,null);
  assert.equal(bot.direction,'down');
  assert.ok(bot.head.x<33);
  assert.equal(slot.looper?.course,undefined);
});
