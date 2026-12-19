import assert from 'node:assert/strict';
import test from 'node:test';
import { roomJSON, validateRoom } from '../domain/model.ts';
import practice from '../rooms/prebuilt/defensive-looper-practice.json' with {type:'json'};
import { advanceTo, beginFreestyleSession, createRun, queueDirection, queueManualBoost, requestFreestyleRespawn } from './engine.ts';

test('the 4,000-point looper grows normally, switches from the opening to its live tail in a continuous session',()=>{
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
  assert.ok(slot.looper?.followingTail,'the bot should steer from its live tail after the first join');

  advanceTo(run,175);
  assert.equal(slot.snake,bot);
  assert.equal(bot.bodyState.visualLength,122);
  assert.equal(bot.result,null);
  assert.ok(slot.looper?.course?.sealed);
  assert.equal(slot.looper.course.inset,heldLane,'live-tail steering should replace the repeated course insets');
});

test('a pursuer crossing the planned lane causes the looper to turn away under the shared physics',()=>{
  const map = validateRoom({...practice,spawn:{x:22,y:16.5,direction:'up'}});
  const run = createRun(map,undefined,()=>0);
  beginFreestyleSession(run);
  const slot = run.passiveTargets![0];
  const bot = slot.snake;
  advanceTo(run,1);
  assert.ok(slot.looper?.course);
  assert.equal(bot.direction,'right');

  advanceTo(run,2.4);
  assert.equal(bot.result,null);
  assert.notEqual(bot.direction,'right');
  assert.ok(bot.head.x<21);

  advanceTo(run,60);
  assert.equal(slot.snake,bot);
  assert.equal(bot.result,null);
  assert.ok(slot.looper?.course?.sealed,'the bot should rebuild after escaping the interception');
});

test('an already looping defender survives a boosted cross-cut on the next player life',()=>{
  const map = validateRoom({...practice,spawn:{x:25,y:45,direction:'right'}});
  const run = createRun(map,undefined,()=>0);
  beginFreestyleSession(run);
  const slot = run.passiveTargets![0], bot = slot.snake;
  advanceTo(run,66);
  assert.ok(run.result);
  assert.ok(slot.looper?.followingTail);

  requestFreestyleRespawn(run);
  advanceTo(run,66);
  queueDirection(run,'up',66);
  queueManualBoost(run,true,66);
  let crossed = false;
  let closest = Infinity;
  for (let tick=1;tick<=360;tick++) {
    if (!crossed && !run.result && run.head.y<31.7) {
      crossed = true;
      queueDirection(run,'left',run.time);
    }
    advanceTo(run,66+tick*.05);
    if (!run.result) closest = Math.min(closest,Math.hypot(run.head.x-bot.head.x,run.head.y-bot.head.y));
  }
  assert.ok(crossed);
  assert.ok(closest<2,'the pursuer should get inside two world units');
  assert.equal(slot.snake,bot);
  assert.equal(bot.result,null);
});
