import assert from 'node:assert/strict';
import test from 'node:test';
import { roomJSON, validateRoom, vector } from '../domain/model.ts';
import practice from '../rooms/prebuilt/defensive-looper-practice.json' with {type:'json'};
import { insideLoop } from './defensive-looper.ts';
import { advanceTo, beginFreestyleSession, createRun, queueDirection, queueManualBoost, requestFreestyleRespawn,
  type SimulationState } from './engine.ts';

function gapFromTail(bot:SimulationState,clockwise:boolean) {
  const {x,y} = vector[bot.direction], sign = clockwise ? 1 : -1;
  let fromTail = 0;
  for (let i=bot.body.length-1;i>0 && fromTail<18;i--) {
    const a = bot.body[i], b = bot.body[i-1];
    const length = Math.abs(b.x-a.x)+Math.abs(b.y-a.y);
    const along = (bot.head.x-a.x)*x+(bot.head.y-a.y)*y;
    const gap = (-(bot.head.x-a.x)*y+(bot.head.y-a.y)*x)*sign;
    if (length>0 && (b.x-a.x)*x+(b.y-a.y)*y>=length-1e-8 &&
        along>=0 && along<=length && fromTail+along<=18 && gap>0 && gap<=.85) return gap;
    fromTail += length;
  }
}

test('the 4K practice looper seals with a live attacker outside and tracks the live tail through corners',()=>{
  const map = validateRoom(practice);
  assert.equal(validateRoom(JSON.parse(roomJSON(map))).bots?.[0].type,'defensive-looper');
  const run = createRun(map,undefined,()=>0);
  beginFreestyleSession(run);
  const slot = run.passiveTargets![0], bot = slot.snake;
  assert.equal(bot.bodyState.targetLength,122);
  assert.equal(bot.bodyState.visualLength,0);

  advanceTo(run,72);
  assert.ok(run.result);
  requestFreestyleRespawn(run);
  advanceTo(run,79);
  assert.equal(run.result,null,'the attacker is alive at the seal');
  assert.equal(slot.snake,bot);
  assert.ok(slot.looper?.course?.sealed);
  assert.equal(insideLoop(run.head,bot.body),false);
  assert.ok(bot.bodyState.visualLength<122);

  let previous = bot.direction;
  let closeAt = -Infinity, turnAt = -Infinity, turns = 0, tightTurns = 0;
  for (let tick=1;tick<=3600;tick++) {
    const time = 79+tick*.035;
    advanceTo(run,time);
    const course = slot.looper?.course;
    if (course?.sealed && gapFromTail(bot,course.clockwise)!==undefined) {
      closeAt = time;
      if (time>turnAt && time-turnAt<=.55) {tightTurns++;turnAt=-Infinity;}
    }
    if (bot.direction!==previous) {
      turns++;
      if (time-closeAt<=.55) turnAt = time;
    }
    previous = bot.direction;
  }
  assert.equal(bot.result,null);
  assert.ok(turns>=12);
  assert.ok(tightTurns>=Math.ceil(turns*.9),`${tightTurns} of ${turns} corners stayed tight`);
});

test('the looper refuses to seal around an attacker who respawns inside the opening',()=>{
  const map = validateRoom({...practice,spawn:{x:15,y:25,direction:'right'},
    obstacles:[{id:'stop-player',x:15.55,y:24.75,width:.5,height:.5,boostable:false}]});
  const run = createRun(map,undefined,()=>0);
  beginFreestyleSession(run);
  const slot = run.passiveTargets![0], bot = slot.snake;
  advanceTo(run,0);
  assert.equal(Boolean(slot.looper?.course),false,'do not build the first course around the attacker');
  advanceTo(run,71.4);
  const opening = slot.looper?.course;
  assert.ok(opening && !opening.sealed && opening.inset>0);
  assert.ok(run.result && insideLoop(map.spawn,bot.body));

  requestFreestyleRespawn(run);
  advanceTo(run,71.53);
  assert.equal(run.result,null);
  assert.equal(bot.result,null);
  assert.notEqual(slot.looper?.course,opening,'abandon the closing lane once the attacker is inside');
  assert.equal(slot.looper?.course?.sealed ?? false,false);
});

test('the same 4K bot stays on its tail through three boosted approaches across player respawns',()=>{
  const run = createRun(validateRoom(practice),undefined,()=>0);
  beginFreestyleSession(run);
  const slot = run.passiveTargets![0], bot = slot.snake;
  advanceTo(run,72);
  requestFreestyleRespawn(run);

  for (let attempt=0;attempt<3;attempt++) {
    let time = run.freestyleSession!.time;
    for (let wait=0;wait<1000;wait++) {
      if (run.result && slot.looper?.followingTail && bot.direction==='left' &&
          bot.head.y>38 && bot.head.x>27 && bot.head.x<29) break;
      time+=.2;
      advanceTo(run,time);
    }
    assert.ok(run.result && slot.looper?.followingTail && bot.head.x>27 && bot.head.x<29,
      `attack ${attempt+1} should start with a live, looping defender`);

    const approachY = bot.head.y+1.75;
    requestFreestyleRespawn(run);
    advanceTo(run,time);
    queueDirection(run,'up',time);
    queueManualBoost(run,true,time);
    let turned = false, closest = Infinity, pressureSamples = 0, tightSamples = 0;
    for (let tick=1;tick<1250 && !run.result;tick++) {
      if (!turned && run.head.y<approachY) {
        queueDirection(run,'right',run.time);
        turned = true;
      }
      advanceTo(run,time+.04*tick);
      if (run.result) break;
      const distance = Math.hypot(run.head.x-bot.head.x,run.head.y-bot.head.y);
      assert.ok(!insideLoop(run.head,bot.body),'keep the attacker outside');
      closest = Math.min(distance,closest);
      if (distance>=6) continue;
      pressureSamples++;
      if (slot.looper?.course?.sealed && gapFromTail(bot,slot.looper.course.clockwise)!==undefined) tightSamples++;
    }
    assert.ok(turned && closest<2 && pressureSamples>=25);
    assert.ok(tightSamples>=pressureSamples*.9,`attack ${attempt+1} lost the tail at close range`);
    assert.equal(slot.snake,bot);
    assert.equal(bot.result,null);
    assert.ok(run.result);
  }
});
