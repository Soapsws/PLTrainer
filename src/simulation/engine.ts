import {cloneRoom, contains, directionBetween, modeFor, roomGoal, validateLatency, validateRoom, validateSpeedMultiplier, validateStartingScore, vector, type GameMode, type Hotspot, type Direction, type Point, type RoomDefinition} from '../domain/model.ts';
import {calibratedProfile} from '../physics/calibrated-profile.ts';
import type {BoostSource, Hit, PhysicsProfile} from '../physics/profile.ts';
import type {RubbingState} from '../physics/calibrated-rubbing.ts';
import {segmentRectFraction} from '../physics/geometry.ts';
import {createBodyState, updateFoodTick} from './body-state.ts';
import { hotspotContact, hotspotPhase } from './modes.ts';
import { sampleTrace, recordTracePoint, startTrace, type TraceRun } from './trace-scoring.ts';
export type RunResult = { kind:'death'|'completed'; elapsed:number; position:Point; detail:string };
type DirectionEvent = {kind:'direction'; arrivalTime:number; direction:Direction};
type InputEvent = {time:number; order:number} & (DirectionEvent | {kind:'boost'; held:boolean});
type PredictedTurn = { direction: Direction; distance: number; inputAt: number };
type SampleTurnJitter = (minimumSeconds:number,maximumSeconds:number)=>number;
const randomTurnJitter:SampleTurnJitter = (minimum,maximum)=>minimum+(maximum-minimum)*Math.random();
export type SimulationState = {
  mode:GameMode;trace:TraceRun|null;recordedPath:Point[]|null;hotspots:Hotspot[];
  room:RoomDefinition;profile:PhysicsProfile;head:Point;body:Point[];
  direction:Direction;speed:number;time:number;result:RunResult|null;activeBoost:BoostSource|null;
  speedMultiplier:number;manualBoost:boolean;pending:InputEvent[];order:number;turns:PredictedTurn[];distanceTravelled:number;
  lastTurnAt:number|null;lastTurnInputAt:number|null;lastTurnDistance:number;lastInputAt:number|null;
  sampleTurnJitter:SampleTurnJitter;
  bodyState: ReturnType<typeof createBodyState>;nextFoodTick: number;
  rubbing:RubbingState|null;nextRubbingTick:number;
};
const EPSILON = 1e-10;
const copy=(p:Point):Point=>({x:p.x,y:p.y});
function trim(body:Point[],length:number) { let remaining=length; for(let i=0;i<body.length-1;i++){const a=body[i],b=body[i+1],d=Math.hypot(a.x-b.x,a.y-b.y); if(d>=remaining){ const t=d ? remaining/d : 0; body.splice(i+1,body.length-i-1,{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});return;} remaining-=d; } }
export function findBoostSurface(s:SimulationState, distance=s.profile.boost.distance):BoostSource|null {
  const p=s.profile.boost;
  return p.sourceAt(s.head,s.direction,s.room.arena,s.room.obstacles,distance,p.boundaryBoostable,p.cornerEligible);
}

function startingBody(room: RoomDefinition, head: Point, direction: Direction, targetLength: number, growth:PhysicsProfile['growth']) {
  const {width, height} = room.arena;
  if (head.x <= 0 || head.x >= width || head.y <= 0 || head.y >= height ||
      room.obstacles.some(obstacle => contains(obstacle, head))) {
    throw new Error('Spawn must be inside the arena and outside obstacles.');
  }

  const heading = vector[direction];
  const boundaryDistance = heading.x === 1 ? head.x : heading.x === -1 ? width - head.x
    : heading.y === 1 ? head.y : height - head.y;
  const candidateLength = growth.initialLength(targetLength,boundaryDistance);
  const end = {x: head.x - heading.x * candidateLength, y: head.y - heading.y * candidateLength};
  let clearFraction = 1;
  for (const obstacle of room.obstacles) {
    const hit = segmentRectFraction(head, end, obstacle);
    if (hit !== null) clearFraction = Math.min(clearFraction, hit);
  }
  const length = candidateLength * clearFraction;
  return {length, tail: {x: head.x - heading.x * length, y: head.y - heading.y * length}};
}

export function createRun(room:RoomDefinition,profile:PhysicsProfile=calibratedProfile,
  sampleJitter:SampleTurnJitter=randomTurnJitter):SimulationState {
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
  const hotspots = mode === 'survival' ? snapshot.hotspots ?? [] : [];
  const startingScore = validateStartingScore(snapshot.startingScore);
  const targetLength = profile.growth.lengthForScore(startingScore);
  const head = copy(spawn);
  const {length, tail} = startingBody(snapshot, head, spawn.direction, targetLength,profile.growth);
  const s:SimulationState={
    mode,trace,recordedPath:null,hotspots,room:snapshot,profile,head,body:[copy(head),tail],direction:spawn.direction,
    speed:profile.movement.baseSpeed*speedMultiplier,speedMultiplier,manualBoost:false,time:0,result:null,activeBoost:null,pending:[],order:0,turns:[],
    distanceTravelled:0,lastTurnAt:null,lastTurnInputAt:null,lastTurnDistance:0,lastInputAt:null,
    sampleTurnJitter:sampleJitter,
    bodyState:createBodyState(startingScore,targetLength,length,snapshot.food),nextFoodTick:profile.food?.intervalSeconds??Infinity,
    rubbing:profile.rubbing ? {charge:0,speed:profile.movement.baseSpeed,targetSpeed:profile.movement.baseSpeed} : null,
    nextRubbingTick:profile.rubbing?.intervalSeconds??Infinity,
  };
  s.activeBoost=findBoostSurface(s);
  return s;
}
export function createTraceRecording(draft:RoomDefinition,sampleJitter?:SampleTurnJitter):SimulationState {
  const room = validateRoom({...draft,mode:'freestyle',countdown:3});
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
function step(s:SimulationState,dt:number,turnDistance:number){
  const p = s.profile;
  // Split the swept movement at the corner, leaving the rest of this frame
  // for motion in the new direction. A later keypress never rewrites this path.
  const distanceToTurn = turnDistance - s.distanceTravelled;
  if (distanceToTurn < s.speed * dt) dt = distanceToTurn / s.speed;
  const v=vector[s.direction],from=copy(s.head);
  const distance = s.speed * dt;
  const to={x:from.x+v.x*distance,y:from.y+v.y*distance};
  const tailTravelAfter = (distance:number) => p.growth.tailTravelAfter(s.bodyState,distance);
  const goal = s.trace?.endpoint ?? (s.mode === 'navigation' ? s.room.goal : null);
  let hit = p.collision.firstCollision({from,to},s.room.arena,s.room.obstacles,goal,s.body,tailTravelAfter);
  for (const spot of s.hotspots) {
    if (hotspotPhase(spot,s.time).kind !== 'active') continue;
    const fraction = hotspotContact(from,to,spot);
    if (fraction !== null && (!hit || fraction <= hit.fraction) &&
        hotspotPhase(spot,s.time + dt * fraction).kind === 'active') {
      hit = {fraction,kind:'death',detail:'hotspot'} satisfies Hit;
    }
  }
  const f=hit?.fraction??1;
  s.head={x:from.x+(to.x-from.x)*f,y:from.y+(to.y-from.y)*f};
  s.body[0]=copy(s.head);
  const tailMoved = tailTravelAfter(distance*f)>0;
  s.bodyState.visualLength = p.growth.lengthAfterTravel(s.bodyState,distance*f);
  if (tailMoved) trim(s.body,s.bodyState.visualLength);
  s.time+=dt*f;
  if (s.trace) sampleTrace(s.trace,from,s.head,s.distanceTravelled,distance*f);
  s.distanceTravelled+=distance*f;
  s.activeBoost=hit?null:findBoostSurface(s);
  if(hit)s.result={kind:hit.kind,elapsed:s.time,position:copy(s.head),detail:hit.detail};
  if (s.result) {
    s.manualBoost = false;
    recordHead(s);
  }
}
function applyTurn(s:SimulationState,turn:PredictedTurn){
  const next = turn.direction;
  s.speed=s.profile.timing.retainSpeedOnTurn(s.speed,s.direction,next);
  s.direction=next;
  recordHead(s);
  s.body.unshift(copy(s.head));
  s.lastTurnAt=s.time;
  s.lastTurnInputAt=turn.inputAt;
  s.lastTurnDistance=s.distanceTravelled;
  s.activeBoost=findBoostSurface(s);
}
export function advanceTo(s:SimulationState,targetSeconds:number){
  if(!Number.isFinite(targetSeconds)||targetSeconds<s.time)return;
  while(!s.result){
    let hotspotBoundary = Infinity;
    for (const spot of s.hotspots) {
      const phase = hotspotPhase(spot,s.time);
      hotspotBoundary = Math.min(hotspotBoundary,phase.next);
      if (phase.kind === 'active' && hotspotContact(s.head,s.head,spot) !== null) {
        s.activeBoost = null;
        s.manualBoost = false;
        s.result={kind:'death',elapsed:s.time,position:copy(s.head),detail:'hotspot'};
        return;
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
      applyTurn(s,turn);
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
    step(s,Math.min(1/240,boundary-s.time),turnTimePending?Infinity:earliestDistance);
  }
}
