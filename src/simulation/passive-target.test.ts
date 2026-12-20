import assert from 'node:assert/strict';
import test from 'node:test';
import { roomJSON, validateRoom } from '../domain/model.ts';
import { firstSnakeContact } from '../physics/geometry.ts';
import { calibratedProfile, foodPickupRules } from '../physics/calibrated-profile.ts';
import obstaclePractice from '../rooms/prebuilt/passive-target-practice-legacy.json' with {type:'json'};
import { advanceTo, createRun, queueDirection, queueManualBoost } from './engine.ts';

const practice = {...obstaclePractice,obstacles:[],passiveTargets:obstaclePractice.passiveTargets.slice(0,1)};
const jitter = (min:number,max:number) => min+.6*(max-min);

test('the built-in target completes repeated laps using the shared turn scheduler with zero bot latency', () => {
  const room = validateRoom({...practice,latencyMs:75,spawn:{x:2,y:2,direction:'right'}});
  const run = createRun(room,undefined,jitter);
  const bot = run.passiveTargets![0].snake;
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
      assert.ok(Math.abs(bot.lastTurnAt-bot.lastTurnInputAt!)<1e-8);
      lastTurnAt = bot.lastTurnAt;
      lastTurnDistance = bot.lastTurnDistance;
      turns++;
    }
  }
  assert.equal(run.result,null);
  assert.equal(bot.result,null);
  assert.equal(run.time,bot.time);
  assert.ok(turns>=8);
  assert.deepEqual(validateRoom(JSON.parse(roomJSON(room))).bots,room.bots);
});

test('a practice round resolves a cutoff, a player crash, and simultaneous head contact when no evasive turn is available', () => {
  for (const [y,outcome,targetOutcome] of [
    [5,undefined,'opponent'],[2,'opponent',undefined],[4,'opponent','opponent'],
  ] as const) {
    const room = validateRoom({...practice,spawn:{x:9,y,direction:'down'},
      passiveTargets:[{...practice.passiveTargets[0],loop:{x:5,y:8,width:10,height:7}}]});
    const run = createRun(room,undefined,jitter);
    run.passiveTargets![0].nextDecision = Infinity;
    advanceTo(run,5);
    assert.equal(run.result?.detail,outcome);
    assert.equal(run.passiveTargets?.[0].snake.result?.detail,targetOutcome);
    if (outcome) assert.equal(run.time,run.passiveTargets?.[0].snake.time);
  }
});

test('the target abandons its patrol to avoid a crossing player and commits to the escape', () => {
  const room = validateRoom({...practice,spawn:{x:9,y:4,direction:'down'},
    passiveTargets:[{...practice.passiveTargets[0],loop:{x:5,y:8,width:10,height:7}}]});
  const run = createRun(room,undefined,jitter);
  const bot = run.passiveTargets![0].snake;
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
  const bot = run.passiveTargets![0].snake;
  assert.notEqual(bot.head.y,room.bots![0].patrol!.y);
  assert.equal(bot.result,null);
  assert.equal(run.result,null);
});

test('three targets steer through the built-in course with walls and snake segments', () => {
  const room = validateRoom(obstaclePractice);
  assert.ok(room.obstacles.some(wall=>wall.kind==='snake-segment' && wall.boostable));
  assert.ok(room.obstacles.some(wall=>wall.kind==='snake-segment' && !wall.boostable));
  const run = createRun(room,undefined,jitter);
  const targets = run.passiveTargets!;
  assert.equal(targets.length,3);
  let rubbedWall = false;
  for (let tick=1;tick<=200;tick++) {
    advanceTo(run,tick*.02);
    rubbedWall ||= targets.some(({snake})=>snake.activeBoost?.id==='upper-wall');
  }
  assert.equal(run.result,null);
  assert.ok(targets.every(({snake})=>snake.time===run.time && snake.result===null && snake.distanceTravelled>5));
  assert.ok(rubbedWall);
});

test('a target can evade another bot’s trail, and a collision does not stop surviving bots', () => {
  const room = validateRoom({...practice,spawn:{x:2,y:15,direction:'right'},passiveTargets:[
    {loop:{x:5,y:8,width:10,height:5},startingScore:400},
    {loop:{x:9,y:5,width:10,height:7},startingScore:400},
  ]});
  for (const reacts of [true,false]) {
    const run = createRun(room,undefined,jitter);
    const [first,second] = run.passiveTargets!;
    second.nextDecision = Infinity;
    queueDirection(second.snake,'down',0);
    if (!reacts) first.nextDecision = Infinity;
    advanceTo(run,3);
    assert.equal(run.result,null);
    assert.equal(second.snake.result,null);
    if (reacts) {
      assert.equal(first.snake.result,null);
      assert.notEqual(first.snake.head.y,8);
    } else {
      assert.equal(first.snake.result?.opponentId,second.snake.snakeId);
      const before = second.snake.head.y;
      advanceTo(run,4);
      assert.ok(second.snake.head.y>before);
      assert.equal(first.snake.time,first.snake.result?.elapsed);
    }
  }
});

test('a target can rub another moving target’s body', () => {
  const room = validateRoom({...practice,spawn:{x:2,y:15,direction:'right'},passiveTargets:[
    {loop:{x:5,y:5,width:8,height:7},startingScore:400},
    {loop:{x:6,y:5.2,width:8,height:7},startingScore:400},
  ]});
  const run = createRun(room,undefined,jitter);
  const [trailing,leading] = run.passiveTargets!;
  advanceTo(run,1.8);
  assert.equal(trailing.snake.activeBoost?.kind,'snake');
  assert.equal(trailing.snake.activeBoost?.id,leading.snake.snakeId);
  assert.ok(trailing.snake.speed>trailing.snake.profile.movement.baseSpeed);
});

test('a target can rub the player but cannot Shift boost or gain eating speed', () => {
  const room = validateRoom({...practice,spawn:{x:9,y:5.2,direction:'right'},food:[{x:8.5,y:5}]});
  const profile = {...calibratedProfile,food:foodPickupRules};
  const run = createRun(room,profile,jitter);
  const bot = run.passiveTargets![0].snake;
  assert.equal(bot.profile,run.profile);
  queueManualBoost(bot,true,0);
  assert.equal(bot.pending.length,0);
  advanceTo(run,.2);
  assert.equal(bot.speed,profile.movement.baseSpeed);
  advanceTo(run,1.8);
  assert.equal(bot.activeBoost?.id,'player');
  assert.ok(bot.speed>profile.movement.baseSpeed);
  assert.equal(bot.manualBoost,false);
  assert.equal(bot.bodyState.score,400);
  assert.equal(bot.bodyState.pendingFoodLength,0);
});

test('a moving snake can catch a retreating tail without colliding with its vacated path', () => {
  const opponent = {from:{x:0,y:2},to:{x:0,y:4}};
  const body = [opponent.from,{x:0,y:0}];
  const caught = firstSnakeContact({from:{x:0,y:-1},to:{x:0,y:3}},opponent,body,2,t=>2*t);
  assert.ok(caught && Math.abs(caught.fraction-.5)<1e-8);
  assert.equal(firstSnakeContact({from:{x:-1,y:.1},to:{x:1,y:.1}},opponent,body,2,t=>2*t),null);
});

test('the last bot can crash without ending the run and fixed respawn restores its authored pose', () => {
  const room = validateRoom({...practice,spawn:{x:2,y:15,direction:'right'},bots:[
    {id:'fixed',type:'passive-heuristic',x:5,y:.1,direction:'up',spawnMode:'fixed',respawnDelay:.7,startingScore:100},
  ]});
  const run = createRun(room,undefined,jitter);
  const bot = run.passiveTargets![0];
  bot.nextDecision = Infinity;
  advanceTo(run,.25);
  const death = bot.snake.result!;
  assert.equal(death.detail,'arena');
  assert.equal(run.result,null);
  advanceTo(run,death.elapsed+.699);
  assert.equal(bot.snake.result,death);
  advanceTo(run,death.elapsed+.7);
  assert.equal(bot.snake.result,null);
  assert.equal(bot.snake.snakeId,'fixed');
  assert.deepEqual(bot.snake.head,{x:5,y:.1});
  assert.equal(bot.snake.room.spawn.direction,'up');
  assert.equal(bot.snake.bodyState.score,100);
  assert.equal(bot.snake.time,run.time);
});

test('bot respawns run independently and a random respawn chooses a new position and heading', () => {
  const room = validateRoom({...practice,spawn:{x:2,y:15,direction:'right'},bots:[
    {id:'random',type:'passive-heuristic',x:5,y:.1,direction:'up',spawnMode:'random',respawnDelay:.5},
    {id:'slower',type:'passive-heuristic',x:7,y:.1,direction:'up',spawnMode:'fixed',respawnDelay:2},
  ]});
  const run = createRun(room,undefined,jitter,undefined,()=>.5);
  const [random,slower] = run.passiveTargets!;
  assert.deepEqual(random.snake.head,{x:5,y:.1});
  assert.equal(random.snake.direction,'up');
  for (const bot of [random,slower]) bot.nextDecision = Infinity;
  advanceTo(run,.25);
  const death = random.snake.result!;
  const slowerDeath = slower.snake.result!;
  assert.equal(death.detail,'arena');
  assert.equal(slowerDeath.detail,'arena');
  advanceTo(run,death.elapsed+.5);
  assert.deepEqual(random.snake.head,{x:room.arena.width/2,y:room.arena.height/2});
  assert.equal(random.snake.direction,'left');
  assert.equal(slower.snake.result,slowerDeath);
  assert.equal(run.result,null);
});

test('a fixed respawn waits for an active hotspot to clear on the shared clock', () => {
  const room = validateRoom({...practice,mode:'survival',spawn:{x:2,y:15,direction:'right'},bots:[
    {id:'fixed',type:'passive-heuristic',x:5,y:5,direction:'right',spawnMode:'fixed',respawnDelay:.1},
  ],hotspots:[{id:'hot',x:5,y:5,radius:1,start:0,warning:.15,active:.55}]});
  const run = createRun(room,undefined,jitter);
  const bot = run.passiveTargets![0];
  bot.nextDecision = Infinity;
  advanceTo(run,.5);
  assert.equal(bot.snake.result?.detail,'hotspot');
  advanceTo(run,.9);
  assert.equal(bot.snake.result,null);
  assert.equal(bot.snake.hotspots,run.hotspots);
  assert.equal(run.result,null);
});
