import {cloneRoom, validateConfig, vector, type Direction, type Point, type RoomDefinition, type RunConfig} from '../domain/model.ts';
import {defaultProfile, type BoostSource, type PhysicsProfile} from '../physics/profile.ts';
import {segmentRectFraction} from '../physics/geometry.ts';
export type RunResult = { kind:'death'|'completed'|'interrupted'; elapsed:number; position:Point; detail:string };
export type SimulationState = {room:RoomDefinition;config:RunConfig;profile:PhysicsProfile;head:Point;body:Point[];direction:Direction;speed:number;time:number;result:RunResult|null;activeBoost:BoostSource|null;pending:{time:number;direction:Direction;order:number}[];order:number};
const copy=(p:Point):Point=>({x:p.x,y:p.y});
function trim(body:Point[],length:number) { let remaining=length; for(let i=0;i<body.length-1;i++){const a=body[i],b=body[i+1],d=Math.hypot(a.x-b.x,a.y-b.y); if(d>=remaining){ const t=d ? remaining/d : 0; body.splice(i+1,body.length-i-1,{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});return;} remaining-=d; } }
function sourceAt(s:SimulationState):BoostSource|null {
  const p=s.profile.boost;
  return p.sourceAt(s.head,s.direction,s.room.arena,s.room.obstacles,p.distance,p.boundaryBoostable,p.cornerEligible);
}
export function createRun(room:RoomDefinition,config:RunConfig,profile:PhysicsProfile=defaultProfile):SimulationState {
  config=validateConfig(config);
  const snapshot=cloneRoom(room),length=profile.dimensions.initialLength(config),v=vector[snapshot.spawn.direction];
  const head={x:snapshot.spawn.x,y:snapshot.spawn.y},tail={x:head.x-v.x*length,y:head.y-v.y*length};
  if(tail.x<=0||tail.y<=0||tail.x>=snapshot.arena.width||tail.y>=snapshot.arena.height||snapshot.obstacles.some(o=>segmentRectFraction(head,tail,o)!==null))throw new Error('Initial body does not fit. Adjust spawn or starting length.');
  const s:SimulationState={room:snapshot,config:{...config},profile,head,body:[copy(head),tail],direction:snapshot.spawn.direction,speed:profile.movement.baseSpeed,time:0,result:null,activeBoost:null,pending:[],order:0};
  s.activeBoost=sourceAt(s);
  return s;
}
export function queueDirection(s:SimulationState,direction:Direction,arrivalSeconds:number){
  const time=Math.max(s.time,s.profile.timing.scheduleInput(arrivalSeconds,s.config));
  s.pending.push({time,direction,order:s.order++});
  s.pending.sort((a,b)=>a.time-b.time||a.order-b.order);
}
function step(s:SimulationState,dt:number){
  const p=s.profile,source=sourceAt(s),initialSpeed=s.speed;
  const speedAfter=(duration:number)=>source
    ?p.movement.advanceSpeed(initialSpeed,p.boost.accelerationAtDistance(source.distance,p.boost.distance,p.boost.maxAcceleration,p.boost.curveExponent),duration,p.movement.baseSpeed,p.movement.candidateHighSpeed)
    :p.boost.decayWithoutSource(initialSpeed,p.movement.baseSpeed,p.boost.decayRate,duration);
  const proposedSpeed=speedAfter(dt),v=vector[s.direction],from=copy(s.head);
  const to={x:from.x+v.x*proposedSpeed*dt,y:from.y+v.y*proposedSpeed*dt};
  const hit=p.collision.firstCollision({from,to},s.room.arena,s.room.obstacles,s.room.goal,s.body);
  const f=hit?.fraction??1;
  s.head={x:from.x+(to.x-from.x)*f,y:from.y+(to.y-from.y)*f};
  s.body[0]=copy(s.head);
  trim(s.body,p.dimensions.initialLength(s.config));
  s.time+=dt*f;
  s.speed=hit?speedAfter(dt*f):proposedSpeed;
  s.activeBoost=hit?null:sourceAt(s);
  if(hit)s.result={kind:hit.kind,elapsed:s.time,position:copy(s.head),detail:hit.detail};
}
function applyTurn(s:SimulationState,request:Direction){
  const next=s.profile.movement.resolveTurn(s.direction,request);
  if(next===s.direction)return;
  s.speed=s.profile.boost.retainSpeedOnTurn(s.speed,s.direction,next);
  s.direction=next;
  s.body.unshift(copy(s.head));
  s.activeBoost=sourceAt(s);
}
export function advanceTo(s:SimulationState,targetSeconds:number){
  if(targetSeconds<s.time)return;
  while(!s.result&&s.time<targetSeconds-1e-10){
    const next=s.pending[0]?.time??Infinity,boundary=Math.min(targetSeconds,next);
    if(boundary>s.time+1e-10){step(s,Math.min(1/240,boundary-s.time));continue}
    const event=s.pending.shift();if(event)applyTurn(s,event.direction);else break;
  }
  while(!s.result&&s.pending.length&&s.pending[0].time<=s.time+1e-10)applyTurn(s,s.pending.shift()!.direction);
}
export function interrupt(s:SimulationState){if(!s.result){s.activeBoost=null;s.result={kind:'interrupted',elapsed:s.time,position:copy(s.head),detail:'focus lost'};}}
