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
  sealed:boolean;
  nextInset?:number;
};
export type LooperState = {course?:Course; refuge?:Rect; retryAt:number};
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
  // Start well inside one body length so the spawn-side trail is still there when we return.
  const {width,height} = bot.room.arena;
  const length = bot.bodyState.targetLength;
  const halfPerimeter = Math.max(17,length*.34);
  const wide = width>=height;
  const availableWidth = width-2*arenaMargin, availableHeight = height-2*arenaMargin;
  const spanX = Math.min(availableWidth,Math.max(halfPerimeter*(wide ? .56 : .44),halfPerimeter-availableHeight));
  const spanY = Math.min(availableHeight,halfPerimeter-spanX);
  if (length<22 || Math.min(spanX,spanY)<9) return;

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
    const course:Course = {box:base,step,clockwise,corner:0,gate:0,inset:0,sealed:false};
    const loop = corners(course,0);
    const edge = loop.findIndex((a,i)=>along(a,loop[wrap(i+1)],heading)>step*2 && a[across]===loop[wrap(i+1)][across]);
    if (edge<0) continue;
    const start = loop[edge], end = loop[wrap(edge+1)];
    const acrossOrigin = bot.head[across]-start[across];
    if (acrossOrigin<arenaMargin || acrossOrigin+minorSize>minorLimit-arenaMargin) continue;
    for (const fraction of [.62,.38,.18,.78]) {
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
    if (trailLength<Math.min(18,bot.bodyState.visualLength*.5) || a[across]!==b[across]) continue;
    const gap = inward*(corner[across]-a[across]);
    if (gap<0 || gap>=laneWidth) continue;
    const ahead = corner[axis]+heading[axis]*.9;
    if (ahead<Math.min(a[axis],b[axis]) || ahead>Math.max(a[axis],b[axis])) continue;
    const inner = a[across]+inward*laneWidth;
    if (inward*(inner-lane)>0) lane = inner;
  }
  return {...corner,[across]:lane};
}

function joinedTailLane(bot:SimulationState,course:Course) {
  const axis = vector[bot.direction].x ? 'x' : 'y';
  const across = axis==='x' ? 'y' : 'x';
  const center = course.box[across]+(across==='x' ? course.box.width : course.box.height)/2;
  let travelled = 0;
  for (let i=bot.body.length-1;i>0 && travelled<8;i--) {
    const from = bot.body[i], to = bot.body[i-1];
    const length = Math.abs(to.x-from.x)+Math.abs(to.y-from.y);
    if (from[across]===to[across] && along(from,to,bot.direction)>0) {
      const distance = along(from,bot.head,bot.direction);
      const gap = (bot.head[across]-from[across])*Math.sign(center-from[across]);
      if (distance>=0 && distance<=Math.min(length,8-travelled) && gap>=.3 && gap<=laneWidth*2.5) return true;
    }
    travelled += length;
  }
  return false;
}

function returnLaneClear(bot:SimulationState,course:Course,loop:Point[],turn:Point,approach:number) {
  let from = turn;
  let travelled = approach;
  // Check the next stepped corner so an outward bend cannot immediately cross the current body.
  for (let leg=0;leg<3;leg++) {
    const start = loop[wrap(course.corner+leg)];
    const end = loop[wrap(course.corner+leg+1)];
    const heading = directionBetween(start,end);
    const distance = along(from,end,heading);
    if (distance<=0) return false;
    const to = {x:from.x+vector[heading].x*distance,y:from.y+vector[heading].y*distance};
    if (bot.profile.collision.firstCollision({from,to},bot.room.arena,bot.room.obstacles,null,bot.body,
      advance=>bot.profile.growth.tailTravelAfter(bot.bodyState,travelled+advance))) return false;
    from = to;
    travelled += distance;
  }
  return true;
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
  const survive = () => passiveTargetTurn(bot.head,bot.direction,state.refuge ?? fallback,nearest,sinceTurn,forecast);
  if (!state.course && bot.time>=state.retryAt) {
    state.course = findCourse(bot);
    if (state.course) state.refuge = state.course.box;
    state.retryAt = bot.time+1.1;
  }
  const course = state.course;
  if (!course) return survive();

  if (!course.sealed && bot.distanceTravelled>=24) course.sealed = joinedTailLane(bot,course);
  const nextCorner = wrap(course.corner+1);
  const offset = wrap(course.corner-course.gate);
  const inwardGate = offset===0 || offset===6;
  const outwardGate = offset%3===0;
  if (outwardGate && course.nextInset===undefined) {
    const inner = course.inset+laneWidth;
    const inward = corners(course,inner);
    if (along(bot.head,inward[course.corner],bot.direction)<bot.speed*.2) {
      const canExpandTo = (outer:number) => {
        const expanded = corners(course,outer);
        const distanceToGate = Math.max(0,along(bot.head,expanded[course.corner],bot.direction));
        const expandTime = distanceToGate/bot.speed;
        const next = directionBetween(expanded[course.corner],expanded[nextCorner]);
        const heading = vector[bot.direction], outgoing = vector[next];
        const turn = {x:bot.head.x+heading.x*distanceToGate,y:bot.head.y+heading.y*distanceToGate};
        const leg = along(turn,expanded[nextCorner],next);
        const exit = {x:turn.x+outgoing.x*leg,y:turn.y+outgoing.y*leg};
        return expandTime<looperLookahead-.4 && leg>1 && expansionClear(bot,opponents,turn,exit) &&
          returnLaneClear(bot,course,expanded,turn,distanceToGate) &&
          forecast([{direction:next,after:expandTime}])>=looperLookahead-EPSILON;
      };
      // A narrow opening between old lanes can be usable even when the next full lane is blocked.
      const outer = course.sealed ? [laneWidth,.45].map(gap=>Math.max(0,course.inset-gap))
        .find(inset=>course.inset-inset>=.3 && canExpandTo(inset)) : undefined;
      course.nextInset = outer ?? (inwardGate && courseClear(bot,course,inner) ? inner : course.inset);
    }
  }

  const inset = course.nextInset ?? course.inset;
  const activeLoop = corners(course,inset);
  let target = activeLoop[course.corner];
  const next = directionBetween(target,activeLoop[nextCorner]);
  if (inset>=course.inset && along(target,activeLoop[nextCorner],next)>course.step*2) {
    target = defendedLane(bot,course,target,next);
  }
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
  course.nextInset = undefined;
  course.corner = nextCorner;
  return next;

}
