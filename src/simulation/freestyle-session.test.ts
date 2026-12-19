import assert from 'node:assert/strict';
import test from 'node:test';
import { newRoom, validateRoom } from '../domain/model.ts';
import { advanceTo, beginFreestyleSession, createRun, createTraceRecording, requestFreestyleRespawn } from './engine.ts';

const room = validateRoom({...newRoom(),spawn:{x:2,y:2,direction:'right'},
  obstacles:[{id:'stop-player',x:2.3,y:1.75,width:.1,height:.5,boostable:false}]});

test('Freestyle keeps a legacy bot moving while the player reviews and respawns only the player',()=>{
  const practice = validateRoom({...room,passiveTargets:[{loop:{x:5,y:8,width:10,height:8},startingScore:400}]});
  const run = createRun(practice,undefined,()=>0);
  beginFreestyleSession(run);
  const bot = run.passiveTargets![0].snake;
  advanceTo(run,.3);
  const death = run.result;
  const deadHead = {...run.head};
  const firstBotHead = {...bot.head};

  advanceTo(run,3);
  assert.equal(death?.detail,'stop-player');
  assert.equal(run.result,death);
  assert.deepEqual(run.head,deadHead);
  assert.notDeepEqual(bot.head,firstBotHead);
  assert.equal(bot.result,null);
  assert.equal(bot.time,run.freestyleSession?.time);
  const botBody = structuredClone(bot.body);

  requestFreestyleRespawn(run);
  advanceTo(run,3);
  assert.equal(run.result,null);
  assert.deepEqual(run.body,[{x:2,y:2},{x:2,y:2}]);
  assert.equal(run.direction,'right');
  assert.equal(run.time,run.freestyleSession?.time);
  assert.equal(run.passiveTargets![0].snake,bot);
  assert.deepEqual(bot.body,botBody);
});

test('fixed respawn waits until a live bot trail has moved off the authored spawn',()=>{
  const practice = validateRoom({...room,bots:[{id:'crossing',type:'passive-heuristic',
    x:2,y:1.5,direction:'down',spawnMode:'fixed',respawnDelay:3}]});
  const run = createRun(practice,undefined,()=>0);
  beginFreestyleSession(run);
  run.passiveTargets![0].nextDecision = Infinity;
  advanceTo(run,.5);
  const death = run.result;
  requestFreestyleRespawn(run);
  advanceTo(run,1.5);
  assert.equal(run.result,death);
  assert.ok(run.freestyleSession?.respawn);

  advanceTo(run,1.75);
  assert.equal(run.result,null);
  assert.equal(run.freestyleSession?.respawn,undefined);
  assert.equal(run.head.y,2);
  assert.ok(run.head.x>=2 && run.head.x<2.3);
});

test('a single bot can crash and respawn on the arena clock while the player remains dead',()=>{
  const practice = validateRoom({...room,bots:[{id:'solo',type:'passive-heuristic',
    x:7,y:.8,direction:'up',spawnMode:'fixed',respawnDelay:.5}]});
  const run = createRun(practice,undefined,()=>0);
  beginFreestyleSession(run);
  const slot = run.passiveTargets![0];
  const firstLife = slot.snake;
  slot.nextDecision = Infinity;
  advanceTo(run,.7);
  assert.equal(run.result?.detail,'stop-player');
  assert.equal(firstLife.result?.detail,'arena');
  advanceTo(run,1.1);
  assert.equal(run.result?.detail,'stop-player');
  assert.notEqual(slot.snake,firstLife);
  assert.equal(slot.snake.result,null);
  assert.equal(slot.snake.time,run.freestyleSession?.time);
});

test('a random Freestyle respawn honors countdown on the arena clock and starts a fresh life',()=>{
  const practice = validateRoom({...room,playerSpawnMode:'random',countdown:.5,startingScore:6000});
  const run = createRun(practice,undefined,()=>0,undefined,()=>.5);
  beginFreestyleSession(run);
  advanceTo(run,1);
  assert.equal(run.result?.detail,'stop-player');
  requestFreestyleRespawn(run);
  advanceTo(run,1.49);
  assert.ok(run.result);
  advanceTo(run,1.5);
  assert.equal(run.result,null);
  assert.deepEqual(run.head,{x:20,y:14});
  assert.notEqual(run.direction,practice.spawn.direction);
  assert.equal(run.bodyState.score,6000);
  assert.equal(run.bodyState.visualLength,0);
  assert.equal(run.freestyleSession?.lifeStartedAt,1.5);
  assert.deepEqual(run.room.spawn,practice.spawn);
});

test('Freestyle continuity does not apply to other modes or trace recording',()=>{
  const navigation = createRun({...room,mode:'navigation',goal:{x:5,y:5,width:2,height:2}});
  const recording = createTraceRecording(room);
  for (const run of [navigation,recording]) {
    beginFreestyleSession(run);
    assert.equal(run.freestyleSession,undefined);
    advanceTo(run,2);
    assert.equal(run.result?.detail,'stop-player');
    assert.equal(run.time,run.result?.elapsed);
  }
});

test('the Freestyle review body is frozen and provides no boost or collision to a bot',()=>{
  const practice = validateRoom({...room,bots:[{id:'review',type:'passive-heuristic',
    x:2.15,y:1.5,direction:'down',spawnMode:'fixed',respawnDelay:3}]});
  const run = createRun(practice,undefined,()=>0);
  beginFreestyleSession(run);
  const bot = run.passiveTargets![0];
  bot.nextDecision = Infinity;
  advanceTo(run,.21);
  assert.ok(run.result);
  const bodyAtDeath = structuredClone(run.body);
  advanceTo(run,1);
  assert.deepEqual(run.body,bodyAtDeath);
  assert.equal(bot.snake.result,null);
  assert.ok(bot.snake.head.y>2);
  assert.equal(bot.snake.activeBoost,null);
});
