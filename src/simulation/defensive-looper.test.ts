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

  advanceTo(run,55);
  assert.ok(run.result);
  assert.equal(bot.result,null);
  assert.ok(bot.body.length>5);
  assert.ok(slot.looper?.course?.sealed,'the head should reach the inside of its live tail before full growth');
  assert.ok(bot.bodyState.visualLength<122);
  const tail = bot.body.at(-1)!;
  assert.equal(bot.direction,'right');
  assert.ok(bot.head.x>=tail.x && bot.head.x-tail.x<8);
  assert.ok(bot.head.y-tail.y>.3 && bot.head.y-tail.y<2.2);

  const heldLane = slot.looper.course.inset;
  requestFreestyleRespawn(run);
  advanceTo(run,55.1);
  assert.equal(run.result,null);
  assert.equal(slot.snake,bot);
  assert.equal(slot.looper!.course!.inset,heldLane);

  advanceTo(run,62);
  assert.equal(slot.snake,bot);
  assert.ok(slot.looper!.course!.inset<heldLane,'the bot should expand when a return lane is clear');

  advanceTo(run,220);
  assert.equal(slot.snake,bot);
  assert.equal(bot.bodyState.visualLength,122);
  assert.equal(bot.result,null);
  assert.ok(slot.looper?.course?.sealed);
});

test('a pursuer crossing the planned lane causes the looper to turn away under the shared physics',()=>{
  const map = validateRoom({...practice,spawn:{x:22,y:16.5,direction:'up'}});
  const run = createRun(map,undefined,()=>0);
  beginFreestyleSession(run);
  const slot = run.passiveTargets![0];
  const bot = slot.snake;
  advanceTo(run,2);
  assert.ok(slot.looper?.course);
  assert.equal(bot.direction,'right');

  advanceTo(run,4);
  assert.equal(bot.result,null);
  assert.equal(bot.direction,'down');
  assert.ok(bot.head.x<22);
  assert.equal(Boolean(slot.looper?.course),false);

  advanceTo(run,60);
  assert.equal(slot.snake,bot);
  assert.equal(bot.result,null);
  assert.ok(slot.looper?.course?.sealed,'the bot should rebuild after escaping the interception');
});
