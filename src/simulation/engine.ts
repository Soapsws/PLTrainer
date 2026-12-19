import {cloneRoom, directionBetween, modeFor, roomGoal, validateLatency, validateRoom, validateSpeedMultiplier, validateStartingScore, vector, type GameMode, type Direction, type Point, type RoomDefinition} from '../domain/model.ts';
import { obstacleContains } from '../domain/obstacles.ts';
import {calibratedProfile} from '../physics/calibrated-profile.ts';
import type {BoostSource, Hit, Motion, PhysicsProfile} from '../physics/profile.ts';
import {firstSnakeContact} from '../physics/geometry.ts';
import type {RubbingState} from '../physics/calibrated-rubbing.ts';
import {createBodyState, updateFoodTick} from './body-state.ts';
import { advanceHotspotSchedule, createHotspotSchedule, hotspotContact, hotspotPhase, type HotspotSchedule } from './modes.ts';
import { sampleTrace, recordTracePoint, startTrace, type TraceRun } from './trace-scoring.ts';
import {passiveTargetDecisionInterval, passiveTargetLookahead, passiveTargetTurn, type PlannedTurn} from './passive-target.ts';
export type RunResult = { kind:'death'|'completed'; elapsed:number; position:Point; detail:string };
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
  passiveTarget?: {snake:SimulationState; nextDecision:number};
  isBot?:true;
};
const EPSILON = 1e-10;
const copy=(p:Point):Point=>({x:p.x,y:p.y});
function trim(body:Point[],length:number) { let remaining=length; for(let i=0;i<body.length-1;i++){const a=body[i],b=body[i+1],d=Math.hypot(a.x-b.x,a.y-b.y); if(d>=remaining){ const t=d ? remaining/d : 0; body.splice(i+1,body.length-i-1,{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});return;} remaining-=d; } }
export function findBoostSurface(s:SimulationState,distance=s.profile.boost.distance,opponent=s.passiveTarget?.snake):BoostSource|null {
  const p=s.profile.boost;
  return p.sourceAt(s.head,s.direction,s.room.arena,s.room.obstacles,distance,p.boundaryBoostable,p.cornerEligible,opponent?.body);
}

function validateSpawn(room:RoomDefinition, head:Point) {
  const {width,height} = room.arena;
  if (head.x<=0 || head.x>=width || head.y<=0 || head.y>=height ||
      room.obstacles.some(obstacle=>obstacleContains(obstacle,head))) {
    throw new Error('Spawn must be inside the arena and outside obstacles.');
  }
}

export function createRun(room:RoomDefinition,profile:PhysicsProfile=calibratedProfile,
  sampleJitter:SampleTurnJitter=randomTurnJitter,randomHotspotTiming:()=>number=Math.random):SimulationState {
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
    sampleTurnJitter:sampleJitter,
    bodyState:createBodyState(startingScore,targetLength,snapshot.food),nextFoodTick:profile.food?.intervalSeconds??Infinity,
    rubbing:profile.rubbing ? {charge:0,speed:profile.movement.baseSpeed,targetSpeed:profile.movement.baseSpeed} : null,
    nextRubbingTick:profile.rubbing?.intervalSeconds??Infinity,
  };
  if (snapshot.passiveTarget) {
    const {loop,startingScore} = snapshot.passiveTarget;
    const targetRoom:RoomDefinition = {...snapshot,passiveTarget:undefined,food:undefined,latencyMs:0,startingScore,
      spawn:{x:loop.x,y:loop.y,direction:'right'}};
    const snake = createRun(targetRoom,profile,sampleJitter);
    snake.isBot = true;
    s.passiveTarget = {snake,nextDecision:0};
    snake.activeBoost = findBoostSurface(snake,profile.boost.distance,s);
  }
  s.activeBoost=findBoostSurface(s);
  return s;
}
export function createTraceRecording(draft:RoomDefinition,sampleJitter?:SampleTurnJitter):SimulationState {
  const room = validateRoom({...draft,mode:'freestyle',countdown:3,passiveTarget:undefined});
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

function updateRubbingSpeed(s:SimulationState) {
  const rubbing = s.profile.rubbing;
  if (!rubbing || !s.rubbing) return;
  const foodSpeed = s.manualBoost ? 0 : s.bodyState.foodSpeed;
  s.speed = rubbing.speedWithFood(s.rubbing.speed,foodSpeed)*s.speedMultiplier;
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
  s.time+=dt*f;
  if (s.trace) sampleTrace(s.trace,from,s.head,s.distanceTravelled,travelled);
  s.distanceTravelled+=travelled;
  if(hit)s.result={kind:hit.kind,elapsed:s.time,position:copy(s.head),detail:hit.detail};
  if (s.result) {
    s.manualBoost = false;
    recordHead(s);
  }
}
function applyTurn(s:SimulationState,turn:PredictedTurn,opponent?:SimulationState){
  const next = turn.direction;
  s.speed=s.profile.timing.retainSpeedOnTurn(s.speed,s.direction,next);
  s.direction=next;
  recordHead(s);
  s.body.unshift(copy(s.head));
  s.lastTurnAt=s.time;
  s.lastTurnInputAt=turn.inputAt;
  s.lastTurnDistance=s.distanceTravelled;
  s.activeBoost=findBoostSurface(s,s.profile.boost.distance,opponent);
}

function nextMove(s:SimulationState,targetSeconds:number,opponent?:SimulationState,maxStep=1/240):number {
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
      else {
        s.manualBoost = event.held;
        updateRubbingSpeed(s);
      }
      continue;
    }

    const timing=s.profile.timing;
    const turn=s.turns[0];
    const earliestTime=turn && s.lastTurnAt!==null?s.lastTurnAt+timing.minimumTurnInterval:-Infinity;
    const earliestDistance=turn?Math.max(turn.distance,s.lastTurnAt===null?-Infinity:s.lastTurnDistance+timing.minimumTurnDistance):Infinity;
    if(turn && s.time>=earliestTime-EPSILON && s.distanceTravelled>=earliestDistance-EPSILON){
      s.turns.shift();
      applyTurn(s,turn,opponent);
      continue;
    }

    const rubbing=s.profile.rubbing;
    if (rubbing && s.rubbing && s.nextRubbingTick<=s.time+EPSILON) {
      rubbing.advance(s.rubbing,s.manualBoost ? 0 : s.activeBoost?.distance ?? null);
      updateRubbingSpeed(s);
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

function pairedHit(snake:SimulationState,motion:Motion,other:SimulationState,otherMotion:Motion,dt:number) {
  const terrain = firstHit(snake,motion,dt);
  const body = firstSnakeContact(motion,otherMotion,other.body,other.bodyState.visualLength,
    fraction=>plannedTailTravel(other,other.speed*dt*fraction));
  return body && (!terrain || body.fraction<terrain.fraction) ? body : terrain;
}

type VisibleSnake = Pick<SimulationState,'head'|'body'|'direction'|'speed'>;

function previewTarget(target:SimulationState,seen:VisibleSnake,turns:PlannedTurn[]) {
  const start = target.time;
  const end = start+passiveTargetLookahead;
  const probe:SimulationState = {...target,body:target.body.slice(),turns:[],pending:[],result:null,
    rubbing:target.rubbing && {...target.rubbing},bodyState:{...target.bodyState,food:[],collectedFood:[]},
    sampleTurnJitter:(_min,max)=>max};
  for (const {direction,after} of turns) queueDirection(probe,direction,start+after);

  // Predict continued movement from the visible heading and speed. The policy never reads future player inputs.
  let seenLength = 0;
  for (let i=1;i<seen.body.length;i++) seenLength += Math.hypot(seen.body[i].x-seen.body[i-1].x,seen.body[i].y-seen.body[i-1].y);
  const other:SimulationState = {...probe,head:seen.head,body:seen.body.slice(),direction:seen.direction,speed:seen.speed,
    // The visible trail could still be growing. Do not plan on its tail disappearing within the forecast.
    bodyState:{...probe.bodyState,visualLength:seenLength,targetLength:seenLength+seen.speed*passiveTargetLookahead}};
  const obstacle = target.profile.collision.firstCollision(motionFor(other,passiveTargetLookahead),target.room.arena,
    target.room.obstacles,null,[]);
  const otherStops = start+passiveTargetLookahead*(obstacle?.fraction ?? 1);

  while (probe.time<end-EPSILON) {
    if (other.time>=otherStops-EPSILON) other.speed = 0;
    const boundary = other.speed>0 ? otherStops : end;
    const dt = nextMove(probe,boundary,other,passiveTargetDecisionInterval);
    if (dt<=0) break;
    const motion = motionFor(probe,dt), otherMotion = motionFor(other,dt);
    const hit = pairedHit(probe,motion,other,otherMotion,dt);
    if (hit) return probe.time-start+dt*hit.fraction;
    moveSnake(probe,motion,dt,1,null);
    moveSnake(other,otherMotion,dt,1,null);
    probe.activeBoost = findBoostSurface(probe,probe.profile.boost.distance,other);
  }
  return probe.time-start;
}

function advanceAgainstTarget(player:SimulationState,targetSeconds:number) {
  const target = player.passiveTarget!;
  const bot = target.snake;
  const loop = player.room.passiveTarget!.loop;
  while (!player.result && !bot.result) {
    if (target.nextDecision<=player.time+EPSILON) {
      target.nextDecision += passiveTargetDecisionInterval;
      if (!bot.pending.length && !bot.turns.length) {
        const sinceTurn = bot.lastTurnAt===null ? Infinity : bot.time-bot.lastTurnAt;
        const turn = passiveTargetTurn(bot.head,bot.direction,loop,player.head,sinceTurn,turns=>previewTarget(bot,player,turns));
        if (turn) queueDirection(bot,turn,bot.time);
      }
    }
    const boundary = Math.min(targetSeconds,target.nextDecision);
    const dt = Math.min(nextMove(player,boundary,bot),nextMove(bot,boundary,player));
    if (dt<=0) break;
    const playerMotion = motionFor(player,dt), botMotion = motionFor(bot,dt);
    const playerHit = pairedHit(player,playerMotion,bot,botMotion,dt), botHit = pairedHit(bot,botMotion,player,playerMotion,dt);
    const fraction = Math.min(playerHit?.fraction ?? 1,botHit?.fraction ?? 1);
    const playerCollision = playerHit && playerHit.fraction<=fraction+EPSILON ? playerHit : null;
    const targetCollision = botHit && botHit.fraction<=fraction+EPSILON ? botHit : null;
    moveSnake(player,playerMotion,dt,fraction,playerCollision);
    moveSnake(bot,botMotion,dt,fraction,targetCollision);
    if (targetCollision && !playerCollision) {
      player.result = {kind:'completed',elapsed:player.time,position:copy(player.head),
        detail:targetCollision.detail==='opponent' ? 'target-cut-off' : 'target-crashed'};
    }
    const ended = Boolean(player.result);
    player.activeBoost = ended ? null : findBoostSurface(player);
    bot.activeBoost = ended ? null : findBoostSurface(bot,bot.profile.boost.distance,player);
    if (ended) player.manualBoost = false;
  }
}

export function advanceTo(s:SimulationState,targetSeconds:number){
  if(!Number.isFinite(targetSeconds)||targetSeconds<s.time)return;
  if (s.passiveTarget) {
    advanceAgainstTarget(s,targetSeconds);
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
