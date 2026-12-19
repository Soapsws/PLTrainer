import assert from 'node:assert/strict';
import test from 'node:test';
import { roomJSON, validateRoom } from '../domain/model.ts';
import { firstSnakeContact } from '../physics/geometry.ts';
import practice from '../rooms/prebuilt/passive-target-practice.json' with {type:'json'};
import { advanceTo, createRun, queueDirection, queueManualBoost } from './engine.ts';

const jitter = (min:number,max:number) => min+.6*(max-min);

test('the built-in target completes repeated laps using the shared turn scheduler and positive jitter', () => {
  const room = validateRoom({...practice,latencyMs:75,spawn:{x:2,y:2,direction:'right'}});
  const run = createRun(room,undefined,jitter);
  const bot = run.passiveTarget!.snake;
  assert.equal(bot.profile,run.profile);
  assert.equal(bot.room.latencyMs,0);
  assert.equal(run.room.latencyMs,75);
  let turns = 0, lastTurnAt = -Infinity, lastTurnDistance = -Infinity;
  for (let tick=1;tick<=2500;tick++) {
    if (!run.pending.length && !run.turns.length) {
      if (run.direction==='right' && run.head.x>=21) queueDirection(run,'down',run.time);
      else if (run.direction==='down' && run.head.y>=15) queueDirection(run,'left',run.time);
      else if (run.direction==='left' && run.head.x<=2) queueDirection(run,'up',run.time);
      else if (run.direction==='up' && run.head.y<=2) queueDirection(run,'right',run.time);
    }
    advanceTo(run,tick*.02);
    if (bot.lastTurnAt!==null && bot.lastTurnAt!==lastTurnAt) {
      assert.ok(bot.lastTurnAt-lastTurnAt>=bot.profile.timing.minimumTurnInterval-1e-9);
      assert.ok(bot.lastTurnDistance-lastTurnDistance>=bot.profile.timing.minimumTurnDistance-1e-9);
      assert.ok(Math.abs(bot.lastTurnAt-bot.lastTurnInputAt!-.009)<1e-8);
      lastTurnAt = bot.lastTurnAt;
      lastTurnDistance = bot.lastTurnDistance;
      turns++;
    }
  }
  assert.equal(run.result,null);
  assert.equal(bot.result,null);
  assert.equal(run.time,bot.time);
  assert.ok(turns>=8);
  assert.deepEqual(validateRoom(JSON.parse(roomJSON(room))).passiveTarget,room.passiveTarget);
});

test('the target gains speed by rubbing another snake and ignores manual boost and food', () => {
  const room = validateRoom({...practice,spawn:{x:9,y:5.2,direction:'right'},food:[{x:9,y:5}]});
  const run = createRun(room,undefined,jitter);
  const bot = run.passiveTarget!.snake;
  const boostSource = () => bot.activeBoost?.kind;
  queueManualBoost(bot,true,0);
  assert.equal(bot.pending.length,0);
  advanceTo(run,.2);
  assert.equal(boostSource(),undefined);
  assert.equal(bot.speed,bot.profile.movement.baseSpeed);
  advanceTo(run,1.8);
  assert.equal(boostSource(),'snake');
  assert.ok(bot.speed>bot.profile.movement.baseSpeed);
  assert.equal(bot.manualBoost,false);
  assert.equal(bot.bodyState.foodSpeed,0);
  assert.equal(bot.bodyState.score,400);

  const trailing = createRun(validateRoom({...practice,spawn:{x:7,y:5.2,direction:'right'}}),undefined,jitter);
  advanceTo(trailing,1.8);
  assert.equal(trailing.activeBoost?.kind,'snake');
  assert.ok(trailing.speed>trailing.profile.movement.baseSpeed);
});

test('a practice round resolves a cutoff, a player crash, and simultaneous head contact when no evasive turn is available', () => {
  for (const [y,outcome,targetOutcome] of [
    [5,'target-cut-off','opponent'],[2,'opponent',undefined],[4,'opponent','opponent'],
  ] as const) {
    const room = validateRoom({...practice,spawn:{x:9,y,direction:'down'},
      passiveTarget:{...practice.passiveTarget,loop:{x:5,y:8,width:10,height:7}}});
    const run = createRun(room,undefined,jitter);
    run.passiveTarget!.nextDecision = Infinity;
    advanceTo(run,6);
    assert.equal(run.result?.detail,outcome);
    assert.equal(run.passiveTarget?.snake.result?.detail,targetOutcome);
    assert.equal(run.time,run.passiveTarget?.snake.time);
  }
});

test('the target abandons its patrol to avoid a crossing player and commits to the escape', () => {
  const room = validateRoom({...practice,spawn:{x:9,y:4,direction:'down'},
    passiveTarget:{...practice.passiveTarget,loop:{x:5,y:8,width:10,height:7}}});
  const run = createRun(room,undefined,jitter);
  const bot = run.passiveTarget!.snake;
  advanceTo(run,1.5);
  assert.equal(bot.direction,'down');
  assert.ok(bot.head.x<9);
  const escapeTurn = bot.lastTurnAt;
  advanceTo(run,2.75);
  assert.equal(bot.lastTurnAt,escapeTurn);
  advanceTo(run,7);
  assert.equal(bot.result,null);
  assert.equal(run.result,null);
});

test('the target safely leaves the patrol line when a wall blocks it', () => {
  const room = validateRoom({...practice,spawn:{x:2,y:15,direction:'right'},
    obstacles:[{id:'block',x:10,y:4,width:.2,height:2,boostable:false}]});
  const run = createRun(room,undefined,jitter);
  advanceTo(run,4);
  const bot = run.passiveTarget!.snake;
  assert.notEqual(bot.head.y,room.passiveTarget!.loop.y);
  assert.equal(bot.result,null);
  assert.equal(run.result,null);
});

test('a moving snake can catch a retreating tail without colliding with its vacated path', () => {
  const opponent = {from:{x:0,y:2},to:{x:0,y:4}};
  const body = [opponent.from,{x:0,y:0}];
  const caught = firstSnakeContact({from:{x:0,y:-1},to:{x:0,y:3}},opponent,body,2,t=>2*t);
  assert.ok(caught && Math.abs(caught.fraction-.5)<1e-8);
  assert.equal(firstSnakeContact({from:{x:-1,y:.1},to:{x:1,y:.1}},opponent,body,2,t=>2*t),null);
});
