import {cloneRoom, directionBetween, directions, insideArena, modeFor, roomGoal, validateLatency, validateRoom, validateSpeedMultiplier, validateStartingScore, vector, type GameMode, type Direction, type BotDefinition, type SpawnPoint, type SpawnMode, type Point, type RoomDefinition} from '../domain/model.ts';
import { obstacleContains } from '../domain/obstacles.ts';
import {calibratedProfile} from '../physics/calibrated-profile.ts';
import type {BoostSource, Hit, Motion, PhysicsProfile} from '../physics/profile.ts';
import {firstSnakeContact, segmentIntersectionFraction} from '../physics/geometry.ts';
import type {RubbingState} from '../physics/calibrated-rubbing.ts';
import {createBodyState, updateFoodTick} from './body-state.ts';
import { advanceHotspotSchedule, createHotspotSchedule, hotspotContact, hotspotPhase, type HotspotSchedule } from './modes.ts';
import { sampleTrace, recordTracePoint, startTrace, type TraceRun } from './trace-scoring.ts';
import {passiveTargetDecisionInterval, passiveTargetLookahead, passiveTargetTurn, type PlannedTurn} from './passive-target.ts';
import {defensiveLooperTurn,looperDecisionInterval,looperLookahead,type LooperState} from './defensive-looper.ts';
export type RunResult = { kind:'death'|'completed'; elapsed:number; position:Point; detail:string; opponentId?:string };
type DirectionEvent = {kind:'direction'; arrivalTime:number; direction:Direction};
type InputEvent = {time:number; order:number} & (DirectionEvent | {kind:'boost'; held:boolean});
type PredictedTurn = { direction: Direction; distance: number; inputAt: number };
type SampleTurnJitter = (minimumSeconds:number,maximumSeconds:number)=>number;
const randomTurnJitter:SampleTurnJitter = (minimum,maximum)=>minimum+(maximum-minimum)*Math.random();
export type SimulationState = {
  mode:GameMode;trace:TraceRun|null;recordedPath:Point[]|null;hotspots:HotspotSchedule[];
  room:RoomDefinition;profile:PhysicsProfile;head:Point;body:Point[];
  direction:Direction;speed:number;time:number;result:RunResult|null;activeBoost:BoostSource|null;
  speedMultiplier:number;manualBoost:boolean;pending:InputEvent[];order:number;turns:PredictedTurn[];distanceTravelled:number;
  lastTurnAt:number|null;lastTurnInputAt:number|null;lastTurnDistance:number;lastInputAt:number|null;
  sampleTurnJitter:SampleTurnJitter;
  bodyState: ReturnType<typeof createBodyState>;nextFoodTick: number;
  rubbing:RubbingState|null;nextRubbingTick:number;
  passiveTargets?: BotSlot[];
  sampleSpawn:()=>number;
  freestyleSession?:FreestyleSession;
  snakeId?:string;
  isBot?:true;
};
type FreestyleSession = {
  time:number; lifeStartedAt:number; lastSpawn:SpawnPoint;
  respawn?:{readyAt:number; nextCheck:number};
};
type BotSlot = {snake:SimulationState; definition:BotDefinition; nextDecision:number; respawnAt?:number; looper?:LooperState};
const EPSILON = 1e-10;
const copy=(p:Point):Point=>({x:p.x,y:p.y});
function trim(body:Point[],length:number) { let remaining=length; for(let i=0;i<body.length-1;i++){const a=body[i],b=body[i+1],d=Math.hypot(a.x-b.x,a.y-b.y); if(d>=remaining){ const t=d ? remaining/d : 0; body.splice(i+1,body.length-i-1,{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});return;} remaining-=d; } }
export function findBoostSurface(s:SimulationState,distance=s.profile.boost.distance,
  opponents:readonly SimulationState[]=s.passiveTargets?.map(({snake})=>snake) ?? []):BoostSource|null {
  const p=s.profile.boost;
  const surfaces = opponents.length ? opponents.filter(other=>other!==s && !other.result)
    .map(other=>({id:other.snakeId!,body:other.body})) : undefined;
  return p.sourceAt(s.head,s.direction,s.room.arena,s.room.obstacles,distance,p.boundaryBoostable,p.cornerEligible,surfaces);
}

function validateSpawn(room:RoomDefinition, head:Point) {
  const {width,height} = room.arena;
  if (head.x<=0 || head.x>=width || head.y<=0 || head.y>=height ||
      room.obstacles.some(obstacle=>obstacleContains(obstacle,head))) {
    throw new Error('Spawn must be inside the arena and outside obstacles.');
  }
}

export function createRun(room:RoomDefinition,profile:PhysicsProfile=calibratedProfile,
  sampleJitter:SampleTurnJitter=randomTurnJitter,randomHotspotTiming:()=>number=Math.random,sampleSpawn:()=>number=Math.random):SimulationState {
  const snapshot = cloneRoom(room);
  snapshot.latencyMs = validateLatency(snapshot.latencyMs);
  const speedMultiplier = validateSpeedMultiplier(snapshot.speedMultiplier);
  const mode = modeFor(snapshot);
  let trace:TraceRun|null = null;
  let spawn = snapshot.spawn;
  if (mode === 'tracer') {
    if (!snapshot.trace || snapshot.trace.length<2) throw new Error('Draw a trace before playing.');
    const endpoint = roomGoal(snapshot);
    if (!endpoint) throw new Error('The trace endpoint must be inside the arena.');
    trace = startTrace(snapshot.trace,endpoint,snapshot.traceDifficulty);
    spawn = {...trace.points[0], direction:directionBetween(trace.points[0],trace.points[1])};
  }
  const hotspots = mode==='survival' ? (snapshot.hotspots ?? []).map(spot=>createHotspotSchedule(spot,randomHotspotTiming)) : [];
  const startingScore = validateStartingScore(snapshot.startingScore);
  const targetLength = profile.growth.lengthForScore(startingScore);
  const head = copy(spawn);
  validateSpawn(snapshot,head);
  const s:SimulationState={
    mode,trace,recordedPath:null,hotspots,room:snapshot,profile,head,body:[copy(head),copy(head)],direction:spawn.direction,
    speed:profile.movement.baseSpeed*speedMultiplier,speedMultiplier,manualBoost:false,time:0,result:null,activeBoost:null,pending:[],order:0,turns:[],
    distanceTravelled:0,lastTurnAt:null,lastTurnInputAt:null,lastTurnDistance:0,lastInputAt:null,
    sampleTurnJitter:sampleJitter,sampleSpawn,
    bodyState:createBodyState(startingScore,targetLength,profile.food ? snapshot.food : undefined),
    nextFoodTick:profile.food?.intervalSeconds??Infinity,
    rubbing:profile.rubbing ? {charge:0,speed:profile.movement.baseSpeed} : null,
    nextRubbingTick:profile.rubbing?.intervalSeconds??Infinity,
  };
  if (snapshot.bots?.length) {
    s.snakeId = 'player';
    s.passiveTargets = snapshot.bots.map(definition=>({snake:createBotAt(s,definition,definition,0),definition,nextDecision:0}));
    const snakes = [s,...s.passiveTargets.map(({snake})=>snake)];
    for (const snake of snakes) snake.activeBoost = findBoostSurface(snake,profile.boost.distance,snakes);
  } else s.activeBoost=findBoostSurface(s);
  return s;
}
function createBotAt(player:SimulationState,definition:BotDefinition,{x,y,direction}:SpawnPoint,time:number) {
  const snake = createRun({...player.room,mode:'freestyle',goal:null,bots:undefined,food:undefined,latencyMs:0,
    startingScore:definition.startingScore,spawn:{x,y,direction}},player.profile,()=>0);
  snake.isBot = true;
  snake.snakeId = definition.id;
  snake.time = time;
  snake.nextFoodTick += time;
  snake.nextRubbingTick += time;
  snake.hotspots = player.hotspots;
  return snake;
}

export function createTraceRecording(draft:RoomDefinition,sampleJitter?:SampleTurnJitter):SimulationState {
  const room = validateRoom({...draft,mode:'freestyle',countdown:3,bots:undefined});
  const run = createRun(room,undefined,sampleJitter);
  run.recordedPath = [copy(run.head)];
  return run;
}

export function endTraceRecording(run:SimulationState,time:number) {
  if (!run.recordedPath || run.result) return;
  advanceTo(run,time);
  if (run.result) return;
  recordTracePoint(run.recordedPath,run.head);
  run.activeBoost = null;
  run.manualBoost = false;
  run.result = {kind:'completed',elapsed:run.time,position:copy(run.head),detail:'recorded trace'};
}

function recordHead(s:SimulationState) {
  const path = s.recordedPath ?? s.trace?.traveledPath;
  if (path) recordTracePoint(path,s.head);
}
function queueInput(s:SimulationState,arrivalSeconds:number,input:DirectionEvent | {kind:'boost';held:boolean}) {
  if (s.result || !Number.isFinite(arrivalSeconds)) return;
  const time = Math.max(s.time,arrivalSeconds);
  s.pending.push({...input,time,order:s.order++});
  s.pending.sort((a,b)=>a.time-b.time||a.order-b.order);
}

export function queueDirection(s:SimulationState,direction:Direction,arrivalSeconds:number){
  queueInput(s,arrivalSeconds,{kind:'direction',direction,arrivalTime:arrivalSeconds});
}

export function queueManualBoost(s:SimulationState,held:boolean,arrivalSeconds:number) {
  if (s.isBot) return;
  queueInput(s,arrivalSeconds,{kind:'boost',held});
}

function predictTurn(s:SimulationState,event:DirectionEvent & {time:number}){
  const previous = s.turns.at(-1);
  const incoming = previous?.direction ?? s.direction;
  const next = s.profile.timing.resolveTurn(incoming,event.direction);
  if (next === incoming) return;

  const timing = s.profile.timing;
  // Rapid perpendicular inputs still queue. Execution enforces the time and distance between corners.
  const rapid = s.lastInputAt !== null && event.time - s.lastInputAt < timing.minimumTurnInterval - EPSILON;

  const latency = Math.max(0,timing.scheduleInput(event.time,s.room.latencyMs ?? 0)-event.time);
  const jitterLimit = Math.max(0,timing.minimumTurnInterval/2);
  const earliestOffset = -Math.min(latency,jitterLimit);
  const jitter = jitterLimit>0
    ? Math.min(jitterLimit,Math.max(earliestOffset,s.sampleTurnJitter(earliestOffset,jitterLimit)))
    : 0;
  const delay = latency+jitter+(rapid ? timing.rapidInputDelay : 0);
  const predictedDistance = timing.predictTurnDistance(s.distanceTravelled,s.speed,delay);
  const previousDistance = previous?.distance ?? (s.lastTurnAt === null ? -Infinity : s.lastTurnDistance);
  s.turns.push({ direction: next, inputAt: event.arrivalTime, distance: Math.max(predictedDistance,previousDistance + timing.minimumTurnDistance) });
  s.lastInputAt = event.time;
}
function motionFor(s:SimulationState,dt:number):Motion {
  const v=vector[s.direction],from=copy(s.head);
  return {from,to:{x:from.x+v.x*s.speed*dt,y:from.y+v.y*s.speed*dt}};
}

function plannedTailTravel(s:SimulationState,distance:number) {
  return s.recordedPath ? 0 : s.profile.growth.tailTravelAfter(s.bodyState,distance);
}

function firstHit(s:SimulationState,motion:Motion,dt:number) {
  const goal = s.trace?.endpoint ?? (s.mode === 'navigation' ? s.room.goal : null);
  let hit = s.profile.collision.firstCollision(motion,s.room.arena,s.room.obstacles,goal,s.body,distance=>plannedTailTravel(s,distance));
  for (const schedule of s.hotspots) {
    if (hotspotPhase(schedule,s.time).kind !== 'active') continue;
    const fraction = hotspotContact(motion.from,motion.to,schedule.spot);
    if (fraction !== null && (!hit || fraction <= hit.fraction) &&
        hotspotPhase(schedule,s.time + dt * fraction).kind === 'active') {
      hit = {fraction,kind:'death',detail:'hotspot'} satisfies Hit;
    }
  }
  return hit;
}

function moveSnake(s:SimulationState,{from,to}:Motion,dt:number,f:number,hit:Hit|null) {
  s.head={x:from.x+(to.x-from.x)*f,y:from.y+(to.y-from.y)*f};
  s.body[0]=copy(s.head);
  const travelled = s.speed*dt*f;
  const tailMoved = plannedTailTravel(s,travelled)>0;
  s.bodyState.visualLength = s.recordedPath
    ? s.bodyState.visualLength+travelled
    : s.profile.growth.lengthAfterTravel(s.bodyState,travelled);
  if (tailMoved) trim(s.body,s.bodyState.visualLength);

  const grownFromFood = Math.min(s.bodyState.pendingFoodLength, travelled);
  s.bodyState.pendingFoodLength -= grownFromFood;
  if (!s.manualBoost) s.bodyState.grownFoodLength += grownFromFood;

  s.time+=dt*f;
  if (s.trace) sampleTrace(s.trace,from,s.head,s.distanceTravelled,travelled);
  s.distanceTravelled+=travelled;
  if(hit)s.result={kind:hit.kind,elapsed:s.time,position:copy(s.head),detail:hit.detail,
    ...(hit.opponentId && {opponentId:hit.opponentId})};
  if (s.result) {
    s.manualBoost = false;
    recordHead(s);
  }
}
function applyTurn(s:SimulationState,turn:PredictedTurn,opponents?:readonly SimulationState[]){
  const next = turn.direction;
  s.speed=s.profile.timing.retainSpeedOnTurn(s.speed,s.direction,next);
  s.direction=next;
  recordHead(s);
  s.body.unshift(copy(s.head));
  s.lastTurnAt=s.time;
  s.lastTurnInputAt=turn.inputAt;
  s.lastTurnDistance=s.distanceTravelled;
  s.activeBoost=findBoostSurface(s,s.profile.boost.distance,opponents);
}

function nextMove(s:SimulationState,targetSeconds:number,opponents?:readonly SimulationState[],maxStep=1/240):number {
  while(!s.result){
    let hotspotBoundary = Infinity;
    for (const schedule of s.hotspots) {
      advanceHotspotSchedule(schedule,s.time);
      const phase = hotspotPhase(schedule,s.time);
      hotspotBoundary = Math.min(hotspotBoundary,phase.next);
      if (phase.kind === 'active' && hotspotContact(s.head,s.head,schedule.spot) !== null) {
        s.activeBoost = null;
        s.manualBoost = false;
        s.result={kind:'death',elapsed:s.time,position:copy(s.head),detail:'hotspot'};
        return 0;
      }
    }
    const event=s.pending[0];
    if(event && event.time<=s.time+EPSILON){
      s.pending.shift();
      if (event.kind==='direction') predictTurn(s,event);
      else s.manualBoost = event.held;
      continue;
    }

    const timing=s.profile.timing;
    const turn=s.turns[0];
    const earliestTime=turn && s.lastTurnAt!==null?s.lastTurnAt+timing.minimumTurnInterval:-Infinity;
    const earliestDistance=turn?Math.max(turn.distance,s.lastTurnAt===null?-Infinity:s.lastTurnDistance+timing.minimumTurnDistance):Infinity;
    if(turn && s.time>=earliestTime-EPSILON && s.distanceTravelled>=earliestDistance-EPSILON){
      s.turns.shift();
      applyTurn(s,turn,opponents);
      continue;
    }

    const rubbing=s.profile.rubbing;
    if (rubbing && s.rubbing && s.nextRubbingTick<=s.time+EPSILON) {
      const rubDistance = s.manualBoost ? 0 : s.activeBoost?.distance ?? null;
      const eatenLength = s.manualBoost ? 0 : s.bodyState.grownFoodLength;
      rubbing.advance(s.rubbing, rubDistance, eatenLength);
      s.bodyState.grownFoodLength = 0;
      s.speed = s.rubbing.speed * s.speedMultiplier;
      s.nextRubbingTick+=rubbing.intervalSeconds;
      continue;
    }
    const food=s.profile.food;
    if(food && s.nextFoodTick<=s.time+EPSILON){
      updateFoodTick(s);
      s.nextFoodTick+=food.intervalSeconds;
      continue;
    }
    if(s.time>=targetSeconds-EPSILON)break;
    const turnTimePending=s.time<earliestTime-EPSILON;
    const boundary=Math.min(targetSeconds,event?.time??Infinity,s.nextFoodTick,s.nextRubbingTick,hotspotBoundary,turnTimePending?earliestTime:Infinity);
    const distanceToTurn = turnTimePending ? Infinity : earliestDistance-s.distanceTravelled;
    return Math.min(maxStep,boundary-s.time,distanceToTurn/s.speed);
  }
  return 0;
}

type SnakeMotion = {snake:SimulationState; motion:Motion};

function worldHit(snake:SimulationState,motion:Motion,motions:SnakeMotion[],dt:number) {
  let first = firstHit(snake,motion,dt);
  for (const {snake:other,motion:otherMotion} of motions) {
    if (other===snake) continue;
    const body = firstSnakeContact(motion,otherMotion,other.body,other.bodyState.visualLength,
      fraction=>plannedTailTravel(other,other.speed*dt*fraction));
    if (body && (!first || body.fraction<first.fraction)) first = {...body,opponentId:other.snakeId};
  }
  return first;
}

type VisibleSnake = Pick<SimulationState,'head'|'body'|'direction'|'speed'|'snakeId'>;

function previewTarget(target:SimulationState,seen:VisibleSnake[],turns:PlannedTurn[],lookahead=passiveTargetLookahead,
  threat?:{id?:string;direction:Direction;after:number},defendTrail=false) {
  const start = target.time;
  const end = start+lookahead;
  const probe:SimulationState = {...target,body:target.body.slice(),turns:[],pending:[],result:null,
    rubbing:target.rubbing && {...target.rubbing},bodyState:{...target.bodyState,food:[],collectedFood:[]},
    hotspots:target.hotspots.map(schedule=>({...schedule,random:()=>.5}))};
  for (const {direction,after} of turns) queueDirection(probe,direction,start+after);

  // Predict continued movement from the visible heading and speed. The policy never reads future player inputs.
  const projected = seen.map(view=>{
    let length = 0;
    for (let i=1;i<view.body.length;i++) length += Math.hypot(view.body[i].x-view.body[i-1].x,view.body[i].y-view.body[i-1].y);
    const snake:SimulationState = {...probe,snakeId:view.snakeId,head:view.head,body:view.body.slice(),
      direction:view.direction,speed:view.speed,
      // The visible trail could still be growing. Keep its tail inside the forecast.
      bodyState:{...probe.bodyState,visualLength:length,targetLength:length+view.speed*lookahead}};
    const hit = target.profile.collision.firstCollision(motionFor(snake,lookahead),target.room.arena,
      target.room.obstacles,null,[]);
    const turn = threat && view.snakeId===threat.id ? threat : undefined;
    return {snake,stopsAt:start+lookahead*(hit?.fraction ?? 1),turn,turnAt:start+(turn?.after ?? Infinity)};
  });
  const opponents = projected.map(({snake})=>snake);

  while (probe.time<end-EPSILON) {
    let boundary = end;
    for (const rival of projected) {
      const {snake,turn} = rival;
      if (snake.time>=rival.stopsAt-EPSILON) snake.speed = 0;
      if (snake.speed<=0 || snake.result) continue;
      if (turn && snake.time>=rival.turnAt-EPSILON) {
        snake.direction = turn.direction;
        rival.turnAt = Infinity;
        const remaining = end-snake.time;
        const blocked = target.profile.collision.firstCollision(motionFor(snake,remaining),target.room.arena,
          target.room.obstacles,null,[]);
        rival.stopsAt = snake.time+remaining*(blocked?.fraction ?? 1);
        if (rival.stopsAt<=snake.time+EPSILON) snake.speed = 0;
      }
      if (snake.speed>0) boundary = Math.min(boundary,rival.stopsAt,rival.turnAt);
    }
    const dt = nextMove(probe,boundary,opponents,passiveTargetDecisionInterval);
    if (dt<=0) break;
    const motion = motionFor(probe,dt);
    const motions = opponents.filter(snake=>!snake.result).map(snake=>({snake,motion:motionFor(snake,dt)}));
    // A hypothetical cut stops at the defender's live trail, just as it does during play.
    const blocked = defendTrail ? motions.map(({motion:attack})=>
      firstSnakeContact(attack,motion,probe.body,probe.bodyState.visualLength,
        fraction=>plannedTailTravel(probe,probe.speed*dt*fraction))) : [];
    const cutoff = Math.min(1,...blocked.map(hit=>hit?.fraction ?? 1));
    const hit = worldHit(probe,motion,motions,dt);
    if (hit && hit.fraction<=cutoff+EPSILON) return probe.time-start+dt*hit.fraction;
    moveSnake(probe,motion,dt,cutoff,null);
    for (const [index,{snake,motion:attack}] of motions.entries()) {
      const hit = blocked[index];
      moveSnake(snake,attack,dt,cutoff,hit && hit.fraction<=cutoff+EPSILON ? hit : null);
    }
    probe.activeBoost = findBoostSurface(probe,probe.profile.boost.distance,opponents);
  }
  return probe.time-start;
}

function respawnPose(player:SimulationState,original:SpawnPoint,mode:SpawnMode,previous:SpawnPoint,
  snakes:SimulationState[],time:number):SpawnPoint|undefined {
  const {arena,obstacles} = player.room;
  const safe = (pose:SpawnPoint) => {
    const heading = vector[pose.direction];
    const distance = Math.min(.12,arena.width/8,arena.height/8);
    // Fixed spawns must wait while occupied, but may face a nearby wall by design.
    const ahead = mode==='fixed' ? pose : {
      x:pose.x+distance*heading.x,y:pose.y+distance*heading.y,
    };
    return insideArena(pose,arena) && !player.profile.collision.firstCollision({from:pose,to:ahead},arena,obstacles,null,[]) &&
      !player.hotspots.some(schedule=>hotspotPhase(schedule,time).kind==='active' &&
        hotspotContact(pose,ahead,schedule.spot)!==null) &&
      !snakes.some(snake=>snake.body.some((point,index)=>index>0 &&
        segmentIntersectionFraction(pose,ahead,snake.body[index-1],point)!==null));
  };
  if (mode==='fixed') return safe(original) ? original : undefined;
  const headings = directions.filter(direction=>direction!==previous.direction);
  const random = player.sampleSpawn;
  for (let attempt=0;attempt<32;attempt++) {
    const pose = {x:arena.width*(.04+.92*random()),y:arena.height*(.04+.92*random()),
      direction:headings[Math.floor(random()*headings.length)]};
    if ((pose.x!==previous.x || pose.y!==previous.y) && safe(pose)) return pose;
  }
}

export function beginFreestyleSession(run:SimulationState) {
  if (run.mode==='freestyle' && !run.recordedPath && !run.isBot && !run.freestyleSession) {
    run.freestyleSession = {time:run.time,lifeStartedAt:run.time,lastSpawn:{...run.room.spawn}};
  }
}

export function requestFreestyleRespawn(run:SimulationState) {
  const session = run.freestyleSession;
  if (!session || run.result?.kind!=='death' || session.respawn) return;
  const readyAt = session.time+(run.room.countdown ?? 0);
  session.respawn = {readyAt,nextCheck:readyAt};
}

function respawnPlayer(player:SimulationState,session:FreestyleSession,spawn:SpawnPoint) {
  const life = createRun({...player.room,spawn,bots:undefined},player.profile,player.sampleTurnJitter);
  life.bodyState.food = player.bodyState.food;
  life.bodyState.collectedFood = player.bodyState.collectedFood;
  Object.assign(player,life,{
    room:player.room,freestyleSession:session,passiveTargets:player.passiveTargets,hotspots:player.hotspots,
    snakeId:player.snakeId,sampleSpawn:player.sampleSpawn,time:session.time,
    nextFoodTick:life.nextFoodTick+session.time,nextRubbingTick:life.nextRubbingTick+session.time,
  });
  session.lifeStartedAt = session.time;
  session.lastSpawn = spawn;
  session.respawn = undefined;
}

function advanceArena(player:SimulationState,targetSeconds:number) {
  const session = player.freestyleSession;
  const targets = player.passiveTargets ?? [];
  const {width,height} = player.room.arena;
  const defaultPatrol = {x:width*.2,y:height*.2,width:width*.6,height:height*.6};
  while (session || !player.result) {
    const time = session?.time ?? player.time;
    for (const schedule of player.hotspots) advanceHotspotSchedule(schedule,time);
    const snakes = targets.filter(({snake})=>!snake.result).map(({snake})=>snake);
    if (!player.result) snakes.unshift(player);
    let boundary = targetSeconds;
    if (session?.respawn) {
      const {respawn} = session;
      if (respawn.nextCheck<=time+EPSILON) {
        const spawn = respawnPose(player,player.room.spawn,player.room.playerSpawnMode ?? 'fixed',session.lastSpawn,snakes,time);
        if (spawn) {
          respawnPlayer(player,session,spawn);
          snakes.unshift(player);
          player.activeBoost = findBoostSurface(player,player.profile.boost.distance,snakes);
        } else respawn.nextCheck = time+.1;
      }
      if (session.respawn) boundary = Math.min(boundary,respawn.nextCheck);
    }
    for (const target of targets) {
      if (!target.snake.result) continue;
      target.respawnAt ??= target.snake.result.elapsed+target.definition.respawnDelay;
      if (target.respawnAt<=time+EPSILON) {
        const pose = respawnPose(player,target.definition,target.definition.spawnMode,target.snake.room.spawn,snakes,time);
        if (pose) {
          target.snake = createBotAt(player,target.definition,pose,time);
          target.nextDecision = time;
          target.looper = undefined;
          target.respawnAt = undefined;
          snakes.push(target.snake);
          target.snake.activeBoost = findBoostSurface(target.snake,target.snake.profile.boost.distance,snakes);
        } else target.respawnAt = time+.1;
      }
      boundary = Math.min(boundary,target.respawnAt ?? Infinity);
    }
    for (const target of targets) {
      const bot = target.snake;
      if (bot.result) continue;
      if (target.nextDecision<=time+EPSILON) {
        const looper = target.definition.type==='defensive-looper';
        target.nextDecision += looper ? looperDecisionInterval : passiveTargetDecisionInterval;
        if (!bot.pending.length && !bot.turns.length) {
          const seen = snakes.filter(snake=>snake!==bot);
          let nearest:SimulationState|undefined;
          let distance = Infinity;
          for (const snake of seen) {
            const candidate = Math.hypot(snake.head.x-bot.head.x,snake.head.y-bot.head.y);
            if (candidate<distance) {nearest=snake;distance=candidate;}
          }
          const sinceTurn = bot.lastTurnAt===null ? Infinity : bot.time-bot.lastTurnAt;
          const patrol = target.definition.patrol ?? defaultPatrol;
          const forecast = (turns:PlannedTurn[])=>previewTarget(bot,seen,turns,
            looper ? looperLookahead : passiveTargetLookahead,undefined,looper);
          // Consider legal perpendicular cuts by a nearby opponent without reading its queued input.
          const rival = looper && nearest && distance<1.2+(bot.speed+nearest.speed)*.85 ? nearest : undefined;
          const pressureForecast = rival && ((turns:PlannedTurn[])=>{
            const cuts:Direction[] = vector[rival.direction].x ? ['up','down'] : ['left','right'];
            return Math.min(forecast(turns),...cuts.map(direction=>previewTarget(bot,seen,turns,looperLookahead,
              {id:rival.snakeId,direction,after:Math.max(.08,bot.profile.timing.minimumTurnInterval)},true)));
          });
          const turn = looper
            ? defensiveLooperTurn(bot,target.looper ??= {retryAt:time},seen,patrol,nearest?.head,forecast,pressureForecast)
            : passiveTargetTurn(bot.head,bot.direction,patrol,nearest?.head,sinceTurn,forecast);
          if (turn) queueDirection(bot,turn,bot.time);
        }
      }
      boundary = Math.min(boundary,target.nextDecision);
    }
    if (!snakes.length) {
      if (session && boundary>time+EPSILON) {session.time=boundary;continue;}
      break;
    }
    const dt = Math.min(...snakes.map(snake=>nextMove(snake,boundary,snakes)));
    if (!session && player.result) break;
    if (snakes.some(snake=>snake.result)) continue;
    if (dt<=0) break;
    const motions = snakes.map(snake=>({snake,motion:motionFor(snake,dt)}));
    const hits = motions.map(({snake,motion})=>worldHit(snake,motion,motions,dt));
    const fraction = Math.min(...hits.map(hit=>hit?.fraction ?? 1));
    motions.forEach(({snake,motion},index)=>{
      const hit = hits[index];
      moveSnake(snake,motion,dt,fraction,hit && hit.fraction<=fraction+EPSILON ? hit : null);
    });
    if (session) session.time += dt*fraction;
    const ended = !session && Boolean(player.result);
    for (const snake of snakes) snake.activeBoost = ended || snake.result ? null : findBoostSurface(snake,snake.profile.boost.distance,snakes);
  }
}

export function advanceTo(s:SimulationState,targetSeconds:number){
  if(!Number.isFinite(targetSeconds)||targetSeconds<(s.freestyleSession?.time ?? s.time))return;
  if (s.passiveTargets || s.freestyleSession) {
    advanceArena(s,targetSeconds);
    return;
  }
  while (!s.result) {
    const dt = nextMove(s,targetSeconds);
    if (dt<=0) break;
    const motion = motionFor(s,dt);
    const hit = firstHit(s,motion,dt);
    moveSnake(s,motion,dt,hit?.fraction ?? 1,hit);
    s.activeBoost = hit ? null : findBoostSurface(s);
  }
}
