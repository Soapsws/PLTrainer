import { directionBetween, vector, type Direction, type Point, type Rect } from '../domain/model.ts';
import type { SimulationState } from './engine.ts';
import { passiveTargetTurn, type PlannedTurn } from './passive-target.ts';

export const looperDecisionInterval = .06;
export const looperLookahead = 2.5;
const laneWidth = .85;
const arenaMargin = 1.25;
const cornerCount = 12;
const EPSILON = 1e-8;

type Course = {
  box:Rect;
  step:number;
  clockwise:boolean;
  corner:number;
  gate:number;
  inset:number;
  lastGateTravel:[number,number];
  nextInset?:number;
};
export type LooperState = {course?:Course; retryAt:number};
type Opponent = Pick<SimulationState,'head'|'body'|'direction'|'speed'>;
type Forecast = (turns:PlannedTurn[])=>number;

const wrap = (corner:number) => (corner+cornerCount)%cornerCount;
const along = (from:Point,to:Point,direction:Direction) =>
  (to.x-from.x)*vector[direction].x+(to.y-from.y)*vector[direction].y;

function corners({box,step,clockwise}:Course,inset:number) {
  const left = box.x+inset, right = box.x+box.width-inset;
  const top = box.y+inset, bottom = box.y+box.height-inset;
  // A step at every corner gives the interior a staggered boundary.
  const points = [
    {x:left+step,y:top},{x:right-step,y:top},
    {x:right-step,y:top+step},{x:right,y:top+step},
    {x:right,y:bottom-step},{x:right-step,y:bottom-step},
    {x:right-step,y:bottom},{x:left+step,y:bottom},
    {x:left+step,y:bottom-step},{x:left,y:bottom-step},
    {x:left,y:top+step},{x:left+step,y:top+step},
  ];
  return clockwise ? points : points.reverse();
}

function courseClear(bot:SimulationState,course:Course,inset:number) {
  if (Math.min(course.box.width,course.box.height)-2*inset<course.step*2+2) return false;
  const loop = corners(course,inset);
  return loop.every((from,index)=>!bot.profile.collision.firstCollision({from,to:loop[wrap(index+1)]},
    bot.room.arena,bot.room.obstacles,null,[]));
}

function findCourse(bot:SimulationState):Course|undefined {
  // Fit a reference lane from the current pose so the opening is driven through normal turns.
  const {width,height} = bot.room.arena;
  const length = bot.bodyState.targetLength;
  const halfPerimeter = length/2+12;
  const wide = width>=height;
  const availableWidth = width-2*arenaMargin, availableHeight = height-2*arenaMargin;
  const spanX = Math.min(availableWidth,Math.max(halfPerimeter*(wide ? .56 : .44),halfPerimeter-availableHeight));
  const spanY = Math.min(availableHeight,halfPerimeter-spanX);
  if (length<22 || Math.min(spanX,spanY)<9 || 2*(spanX+spanY)<length*.88) return;

  const heading = bot.direction;
  const horizontal = vector[heading].x!==0;
  const axis = horizontal ? 'x' : 'y';
  const across = horizontal ? 'y' : 'x';
  const sign = vector[heading][axis];
  const majorLimit = horizontal ? width : height;
  const minorLimit = horizontal ? height : width;
  const majorSize = horizontal ? spanX : spanY;
  const minorSize = horizontal ? spanY : spanX;
  const base = {x:0,y:0,width:spanX,height:spanY};
  const step = Math.min(3.6,Math.min(spanX,spanY)*.14);
  for (const clockwise of [true,false]) {
    const course:Course = {box:base,step,clockwise,corner:0,gate:0,inset:0,lastGateTravel:[-Infinity,-Infinity]};
    const loop = corners(course,0);
    const edge = loop.findIndex((a,i)=>along(a,loop[wrap(i+1)],heading)>step*2 && a[across]===loop[wrap(i+1)][across]);
    if (edge<0) continue;
    const start = loop[edge], end = loop[wrap(edge+1)];
    const acrossOrigin = bot.head[across]-start[across];
    if (acrossOrigin<arenaMargin || acrossOrigin+minorSize>minorLimit-arenaMargin) continue;
    for (const fraction of [.18,.35,.55,.72]) {
      const desiredStart = bot.head[axis]-sign*along(start,end,heading)*fraction;
      const origin = Math.max(arenaMargin,Math.min(majorLimit-majorSize-arenaMargin,desiredStart-start[axis]));
      const onEdge = sign*(bot.head[axis]-origin-start[axis]);
      if (onEdge<0 || along(start,end,heading)-onEdge<1.5) continue;
      const fitted = {...course,box:{...base,[axis]:origin,[across]:acrossOrigin},corner:wrap(edge+1),gate:edge};
      if (courseClear(bot,fitted,0)) return fitted;
    }
  }
}

function defendedLane(bot:SimulationState,course:Course,corner:Point,next:Direction) {
  const heading = vector[next];
  const axis = heading.x ? 'x' : 'y';
  const across = heading.x ? 'y' : 'x';
  const center = course.box[across]+(across==='x' ? course.box.width : course.box.height)/2;
  const inward = Math.sign(center-corner[across]);
  let lane = corner[across];
  // Only older parallels on the exterior can move the target lane inward.
  let trailLength = 0;
  for (let i=1;i<bot.body.length;i++) {
    const a = bot.body[i-1], b = bot.body[i];
    trailLength += Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
    if (trailLength<bot.bodyState.targetLength*.38 || a[across]!==b[across]) continue;
    const gap = inward*(corner[across]-a[across]);
    if (gap<0 || gap>=laneWidth) continue;
    const ahead = corner[axis]+heading[axis]*.9;
    if (ahead<Math.min(a[axis],b[axis]) || ahead>Math.max(a[axis],b[axis])) continue;
    const inner = a[across]+inward*laneWidth;
    if (inward*(inner-lane)>0) lane = inner;
  }
  return {...corner,[across]:lane};
}

function expansionClear(bot:SimulationState,opponents:Opponent[],corner:Point,nextCorner:Point) {
  // A fast rival could reach the transition from another heading before we clear it.
  const reach = Math.max(2.8,bot.profile.movement.candidateHighSpeed*bot.speedMultiplier*1.1);
  return opponents.every(({head})=>{
    const x = Math.max(Math.min(corner.x,nextCorner.x),Math.min(Math.max(corner.x,nextCorner.x),head.x));
    const y = Math.max(Math.min(corner.y,nextCorner.y),Math.min(Math.max(corner.y,nextCorner.y),head.y));
    return Math.hypot(head.x-x,head.y-y)>reach;
  });
}

export function defensiveLooperTurn(bot:SimulationState,state:LooperState,opponents:Opponent[],fallback:Rect,
  nearest:Point|undefined,forecast:Forecast):Direction|undefined {
  const sinceTurn = bot.lastTurnAt===null ? Infinity : bot.time-bot.lastTurnAt;
  const survive = () => passiveTargetTurn(bot.head,bot.direction,fallback,nearest,sinceTurn,forecast);
  if (!state.course && bot.time>=state.retryAt) {
    state.course = findCourse(bot);
    state.retryAt = bot.time+1.1;
  }
  const course = state.course;
  if (!course) return survive();

  const nextCorner = wrap(course.corner+1);
  const gate = course.corner===course.gate ? 0 : course.corner===wrap(course.gate+6) ? 1 : undefined;
  if (gate!==undefined && course.nextInset===undefined) {
    const inner = course.inset+laneWidth;
    const inward = corners(course,inner);
    if (along(bot.head,inward[course.corner],bot.direction)<bot.speed*.2) {
      const outer = Math.max(0,course.inset-laneWidth);
      const expanded = corners(course,outer);
      const distanceToGate = Math.max(0,along(bot.head,expanded[course.corner],bot.direction));
      const expandTime = distanceToGate/bot.speed;
      const next = directionBetween(expanded[course.corner],expanded[nextCorner]);
      const previousVisit = course.lastGateTravel[gate];
      const tailHasCleared = Number.isFinite(previousVisit) &&
        bot.distanceTravelled+distanceToGate-previousVisit>bot.bodyState.targetLength+course.step+2;
      const safeExpansion = course.inset>=laneWidth-EPSILON && tailHasCleared && expandTime<looperLookahead-.4 &&
        expansionClear(bot,opponents,expanded[course.corner],expanded[nextCorner]) &&
        forecast([{direction:next,after:expandTime}])>=looperLookahead-EPSILON;
      course.nextInset = safeExpansion ? outer : courseClear(bot,course,inner) ? inner : course.inset;
    }
  }

  const inset = course.nextInset ?? course.inset;
  const activeLoop = corners(course,inset);
  let target = activeLoop[course.corner];
  const next = directionBetween(target,activeLoop[nextCorner]);
  if (inset>=course.inset) target = defendedLane(bot,course,target,next);
  const approach = along(bot.head,target,bot.direction);
  const after = Math.max(0,approach/bot.speed);
  const following = directionBetween(activeLoop[nextCorner],activeLoop[wrap(nextCorner+1)]);
  const nextAfter = after+Math.max(0,along(bot.head,activeLoop[nextCorner],next)/bot.speed);
  const planned:PlannedTurn[] = [];
  if (after<looperLookahead) planned.push({direction:next,after});
  if (nextAfter>after+.15 && nextAfter<looperLookahead) planned.push({direction:following,after:nextAfter});
  if (forecast(planned)<Math.min(.7,after+.35)) {
    state.course = undefined;
    state.retryAt = bot.time+1.1;
    return survive();
  }
  if (approach>EPSILON) return;
  if (inset!==course.inset) course.inset = inset;
  if (gate!==undefined) course.lastGateTravel[gate] = bot.distanceTravelled;
  course.nextInset = undefined;
  course.corner = nextCorner;
  return next;

}
