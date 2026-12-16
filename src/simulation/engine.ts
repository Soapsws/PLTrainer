import {cloneRoom, contains, directionBetween, modeFor, traceEndpoint, validateConfig, validateRoom, vector, type GameMode, type Hotspot, type Direction, type Point, type RoomDefinition, type RunConfig} from '../domain/model.ts';
import {defaultProfile, type BoostSource, type Hit, type PhysicsProfile} from '../physics/profile.ts';
import {segmentRectFraction} from '../physics/geometry.ts';
import {createReferenceTickState, growReferenceBody, updatePhysicsTick} from './reference-tick.ts';
import { hotspotContact, hotspotPhase, recordTracePoint, sampleTrace, startTrace, type TraceRun } from './modes.ts';
export type RunResult = { kind:'death'|'completed'; elapsed:number; position:Point; detail:string };
export type DirectionEvent = {time:number;arrivalTime:number;direction:Direction;order:number};
type PredictedTurn = { direction: Direction; distance: number; inputAt: number };
export type SimulationState = {
  mode:GameMode;trace:TraceRun|null;recordedPath:Point[]|null;hotspots:Hotspot[];
  room:RoomDefinition;config:RunConfig;profile:PhysicsProfile;head:Point;body:Point[];
  direction:Direction;speed:number;time:number;result:RunResult|null;activeBoost:BoostSource|null;
  pending:DirectionEvent[];order:number;turns:PredictedTurn[];distanceTravelled:number;
  lastTurnAt:number|null;lastTurnInputAt:number|null;lastTurnDistance:number;lastInputAt:number|null;
  referenceTick: ReturnType<typeof createReferenceTickState>;nextPhysicsTick: number;
};
const EPSILON = 1e-10;
const copy=(p:Point):Point=>({x:p.x,y:p.y});
function trim(body:Point[],length:number) { let remaining=length; for(let i=0;i<body.length-1;i++){const a=body[i],b=body[i+1],d=Math.hypot(a.x-b.x,a.y-b.y); if(d>=remaining){ const t=d ? remaining/d : 0; body.splice(i+1,body.length-i-1,{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});return;} remaining-=d; } }
export function findBoostSurface(s:SimulationState, distance=s.profile.boost.distance):BoostSource|null {
  const p=s.profile.boost;
  return p.sourceAt(s.head,s.direction,s.room.arena,s.room.obstacles,distance,p.boundaryBoostable,p.cornerEligible);
}

function startingBody(room: RoomDefinition, head: Point, direction: Direction, targetLength: number) {
  const {width, height} = room.arena;
  if (head.x <= 0 || head.x >= width || head.y <= 0 || head.y >= height ||
      room.obstacles.some(obstacle => contains(obstacle, head))) {
    throw new Error('Spawn must be inside the arena and outside obstacles.');
  }

  const heading = vector[direction];
  const boundaryDistance = heading.x === 1 ? head.x : heading.x === -1 ? width - head.x
    : heading.y === 1 ? head.y : height - head.y;
  const candidateLength = Math.min(targetLength, boundaryDistance);
  const end = {x: head.x - heading.x * candidateLength, y: head.y - heading.y * candidateLength};
  let clearFraction = 1;
  for (const obstacle of room.obstacles) {
    const hit = segmentRectFraction(head, end, obstacle);
    if (hit !== null) clearFraction = Math.min(clearFraction, hit);
  }
  const length = candidateLength * clearFraction;
  return {length, tail: {x: head.x - heading.x * length, y: head.y - heading.y * length}};
}

export function createRun(room:RoomDefinition,config:RunConfig,profile:PhysicsProfile=defaultProfile):SimulationState {
  config=validateConfig(config);
  const snapshot = cloneRoom(room);
  const mode = modeFor(snapshot);
  let trace:TraceRun|null = null;
  let spawn = snapshot.spawn;
  if (mode === 'tracer') {
    if (!snapshot.trace || snapshot.trace.length<2) throw new Error('Draw a trace before playing.');
    const endpoint = traceEndpoint(snapshot.trace,snapshot.arena);
    if (!endpoint) throw new Error('The trace endpoint must be inside the arena.');
    trace = startTrace(snapshot.trace,endpoint);
    spawn = {...trace.points[0], direction:directionBetween(trace.points[0],trace.points[1])};
  }
  const hotspots = mode === 'survival' ? snapshot.hotspots ?? [] : [];
  const targetLength = profile.dimensions.lengthForScore(config.startingScore);
  const head = copy(spawn);
  const {length, tail} = startingBody(snapshot, head, spawn.direction, targetLength);
  const s:SimulationState={
    mode,trace,recordedPath:null,hotspots,room:snapshot,config:{...config},profile,head,body:[copy(head),tail],direction:spawn.direction,
    speed:profile.movement.baseSpeed,time:0,result:null,activeBoost:null,pending:[],order:0,turns:[],
    distanceTravelled:0,lastTurnAt:null,lastTurnInputAt:null,lastTurnDistance:0,lastInputAt:null,
    referenceTick:createReferenceTickState(config.startingScore,targetLength,length,snapshot.food),nextPhysicsTick:profile.tick?.intervalSeconds??Infinity,
  };
  s.activeBoost=findBoostSurface(s);
  return s;
}
export function createTraceRecording(draft:RoomDefinition,config:RunConfig):SimulationState {
  const room = validateRoom({...draft,mode:'freestyle'});
  const run = createRun(room,config);
  run.recordedPath = [copy(run.head)];
  return run;
}

export function endTraceRecording(run:SimulationState,time:number) {
  if (!run.recordedPath || run.result) return;
  advanceTo(run,time);
  if (run.result) return;
  recordTracePoint(run.recordedPath,run.head);
  run.activeBoost = null;
  run.result = {kind:'completed',elapsed:run.time,position:copy(run.head),detail:'recorded trace'};
}

function recordHead(s:SimulationState) {
  const path = s.recordedPath ?? s.trace?.traveledPath;
  if (path) recordTracePoint(path,s.head);
}
export function queueDirection(s:SimulationState,direction:Direction,arrivalSeconds:number){
  if(s.result || !Number.isFinite(arrivalSeconds))return;
  const time=Math.max(s.time,arrivalSeconds);
  s.pending.push({time,arrivalTime:arrivalSeconds,direction,order:s.order++});
  s.pending.sort((a,b)=>a.time-b.time||a.order-b.order);
}
function predictTurn(s:SimulationState,event:DirectionEvent){
  const previous = s.turns.at(-1);
  const incoming = previous?.direction ?? s.direction;
  const next = s.profile.movement.resolveTurn(incoming,event.direction);
  if (next === incoming) return;

  const timing = s.profile.timing;
  // Rapid perpendicular inputs still queue. Execution enforces the time and distance between corners.
  const rapid = s.lastInputAt !== null && event.time - s.lastInputAt < timing.minimumTurnInterval - EPSILON;

  const delay = Math.max(0,timing.scheduleInput(event.time,s.config) - event.time) +
    (rapid ? timing.rapidInputDelay : 0);
  const predictedDistance = s.distanceTravelled + s.speed * delay;
  const previousDistance = previous?.distance ?? (s.lastTurnAt === null ? -Infinity : s.lastTurnDistance);
  s.turns.push({ direction: next, inputAt: event.arrivalTime, distance: Math.max(predictedDistance,previousDistance + timing.minimumTurnDistance) });
  s.lastInputAt = event.time;
}
function step(s:SimulationState,dt:number,turnDistance:number){
  const p=s.profile,source=findBoostSurface(s),initialSpeed=s.speed;
  const speedAfter=(duration:number)=>{
    if(p.tick)return initialSpeed;
    return source
      ?p.movement.advanceSpeed(initialSpeed,p.boost.accelerationAtDistance(source.distance,p.boost.distance,p.boost.maxAcceleration,p.boost.curveExponent),duration,p.movement.baseSpeed,p.movement.candidateHighSpeed)
      :p.boost.decayWithoutSource(initialSpeed,p.movement.baseSpeed,p.boost.decayRate,duration);
  };
  // Split the swept movement at the corner, leaving the rest of this frame
  // for motion in the new direction. A later keypress never rewrites this path.
  const distanceToTurn = turnDistance - s.distanceTravelled;
  if (distanceToTurn < speedAfter(dt) * dt) {
    if (p.tick) {
      dt = distanceToTurn / initialSpeed;
    } else {
      let lo = 0, hi = dt;
      for (let i = 0; i < 35; i++) {
        const mid = (lo + hi) / 2;
        if (speedAfter(mid) * mid < distanceToTurn) lo = mid;
        else hi = mid;
      }
      dt = hi;
    }
  }
  const proposedSpeed=speedAfter(dt),v=vector[s.direction],from=copy(s.head);
  const distance = proposedSpeed * dt;
  const to={x:from.x+v.x*distance,y:from.y+v.y*distance};
  const growthRemaining = s.referenceTick.targetLength - s.referenceTick.visualLength;
  const goal = s.trace?.endpoint ?? (s.mode === 'navigation' ? s.room.goal : null);
  let hit = p.collision.firstCollision({from,to},s.room.arena,s.room.obstacles,goal,s.body,growthRemaining);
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
  growReferenceBody(s.referenceTick,distance*f);
  if (distance * f > growthRemaining) trim(s.body,s.referenceTick.visualLength);
  s.time+=dt*f;
  if (s.trace) sampleTrace(s.trace,from,s.head,s.distanceTravelled,distance*f);
  s.distanceTravelled+=distance*f;
  s.speed=hit?speedAfter(dt*f):proposedSpeed;
  s.activeBoost=hit?null:findBoostSurface(s);
  if(hit)s.result={kind:hit.kind,elapsed:s.time,position:copy(s.head),detail:hit.detail};
  if (s.result) recordHead(s);
}
function applyTurn(s:SimulationState,turn:PredictedTurn){
  const next = turn.direction;
  s.speed=s.profile.boost.retainSpeedOnTurn(s.speed,s.direction,next);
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
        s.result={kind:'death',elapsed:s.time,position:copy(s.head),detail:'hotspot'};
        return;
      }
    }
    const event=s.pending[0];
    if(event && event.time<=s.time+EPSILON){
      s.pending.shift();
      predictTurn(s,event);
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

    const tick=s.profile.tick;
    if(tick && s.nextPhysicsTick<=s.time+EPSILON){
      updatePhysicsTick(s);
      s.nextPhysicsTick+=tick.intervalSeconds;
      continue;
    }
    if(s.time>=targetSeconds-EPSILON)break;
    const turnTimePending=s.time<earliestTime-EPSILON;
    const boundary=Math.min(targetSeconds,event?.time??Infinity,s.nextPhysicsTick,hotspotBoundary,turnTimePending?earliestTime:Infinity);
    step(s,Math.min(1/240,boundary-s.time),turnTimePending?Infinity:earliestDistance);
  }
}
