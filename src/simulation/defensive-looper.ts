import { directionBetween, vector, type Direction, type Point, type Rect } from '../domain/model.ts';
import type { SimulationState } from './engine.ts';
import { segmentRectFraction } from '../physics/geometry.ts';
import { passiveTargetTurn, type PlannedTurn } from './passive-target.ts';

export const looperDecisionInterval = .06;
export const looperLookahead = 2.5;
const laneWidth = .52;
const tailWindow = 18;
const maxTailGap = 1.05;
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
};
export type LooperState = {
  course?:Course; refuge?:Rect; retryAt:number; followingTail?:boolean; lostLaneAt?:number;
  release?:{target:Point; direction:Direction};
};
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

function findCourse(bot:SimulationState,opponents:Opponent[]):Course|undefined {
  // Finish the opening just before full growth, so the head can match the tail once it starts moving.
  const {width,height} = bot.room.arena;
  const length = bot.bodyState.targetLength;
  const halfPerimeter = Math.max(17,length*.485);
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
      const outline = corners(fitted,0);
      if (opponents.every(({head})=>!insideLoop(head,outline)) && courseClear(bot,fitted,0)) return fitted;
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

export function insideLoop(point:Point,outline:readonly Point[]) {
  let winding = 0;
  const edgeMargin = {x:point.x-.16,y:point.y-.16,width:.32,height:.32};
  for (let i=0,j=outline.length-1;i<outline.length;j=i++) {
    const a = outline[j], b = outline[i];
    if (segmentRectFraction(a,b,edgeMargin)!==null) return true;
    if ((a.y>point.y)!==(b.y>point.y) && point.x<a.x+(b.x-a.x)*(point.y-a.y)/(b.y-a.y)) {
      winding += b.y>a.y ? 1 : -1;
    }
  }
  return winding!==0;
}

function sealOutline(bot:SimulationState,lane:TailLane) {
  // Close the opening at the actual tail-side segment, rather than the planned course bounds.
  return [...bot.body.slice(0,lane.segment+1),lane.acrossPoint];
}

function perpendicular(direction:Direction):readonly [Direction,Direction] {
  return vector[direction].x ? ['up','down'] : ['left','right'];
}

function inwardNormal(direction:Direction,clockwise:boolean) {
  const {x,y} = vector[direction], sign = clockwise ? 1 : -1;
  return {x:-y*sign,y:x*sign};
}

type TailLane = {
  corner:Point; distanceFromTail:number; direction:Direction; gap:number; remaining:number;
  segment:number; acrossPoint:Point; lead:number;
  following?:{direction:Direction; corner:Point};
};

function liveTailLane(bot:SimulationState,clockwise:boolean,heading=bot.direction):TailLane|undefined {
  const normal = inwardNormal(heading,clockwise);
  let best:TailLane|undefined;
  let distanceFromTail = 0;
  const window = Math.min(tailWindow,bot.bodyState.visualLength*.5);
  for (let i=bot.body.length-1;i>1 && distanceFromTail<window;i--) {
    const from = bot.body[i], end = bot.body[i-1], next = bot.body[i-2];
    const length = Math.abs(from.x-end.x)+Math.abs(from.y-end.y);
    const atStart = distanceFromTail;
    distanceFromTail += length;
    if (!length || along(from,end,heading)<length-EPSILON || (end.x===next.x && end.y===next.y)) continue;
    const progress = along(from,bot.head,heading);
    const gap = (bot.head.x-from.x)*normal.x+(bot.head.y-from.y)*normal.y;
    const lead = atStart+Math.max(0,Math.min(progress,length));
    if (lead>window || progress<-.75 || progress>length+.42 || gap<.19 || gap>maxTailGap) continue;
    const direction = directionBetween(end,next);
    if (direction===heading) continue;
    const nextNormal = inwardNormal(direction,clockwise);
    const inside = laneWidth;
    const target = {x:end.x+nextNormal.x*inside,y:end.y+nextNormal.y*inside};
    const remaining = along(bot.head,target,heading);
    if (remaining<-.65) continue;
    if (!best || lead+3*Math.abs(gap-laneWidth)<best.lead+3*Math.abs(best.gap-laneWidth)) {
      const after = bot.body[i-3];
      const followingDirection = after && (after.x!==next.x || after.y!==next.y) ? directionBetween(next,after) : undefined;
      const normal = followingDirection ? inwardNormal(followingDirection,clockwise) : undefined;
      const following = followingDirection && normal ? {
        direction:followingDirection,corner:{x:next.x+normal.x*inside,y:next.y+normal.y*inside},
      } : undefined;
      const acrossPoint = {x:from.x+vector[heading].x*Math.max(0,Math.min(progress,length)),
        y:from.y+vector[heading].y*Math.max(0,Math.min(progress,length))};
      best = {corner:end,distanceFromTail,direction,gap,remaining,following,segment:i-1,acrossPoint,lead};
    }
  }
  return best;
}

function flightFrom(bot:SimulationState,opponents:Opponent[],forecast:Forecast,pressureForecast?:Forecast,leaveOpening=false) {
  const exits = perpendicular(bot.direction);
  let best:Direction|undefined;
  let bestScore = -Infinity;
  for (const direction of [undefined,...exits]) {
    const heading = direction ?? bot.direction;
    const movement = vector[heading];
    const away = opponents.reduce((value,{head})=>{
      const x = bot.head.x-head.x, y = bot.head.y-head.y;
      return value+(x*movement.x+y*movement.y)/Math.max(1,x*x+y*y);
    },0);
    const opening:PlannedTurn[] = direction ? [{direction,after:0}] : [];
    const straight = forecast(opening);
    let score = -Infinity;
    const options = [opening,...perpendicular(heading).flatMap(exit=>[.28,.65,1.1]
      .filter(after=>after+.12<straight).map(after=>[...opening,{direction:exit,after}]))];
    for (const plan of options) {
      const baseline = plan===opening ? straight : forecast(plan);
      if (baseline<.12) continue;
      const worst = pressureForecast && baseline>=.35 ? pressureForecast(plan) : baseline;
      // When a head is inside the opening, prefer a safe peel-away over continuing the seal.
      const openingPenalty = leaveOpening && direction===undefined ? 1.8 : 0;
      score = Math.max(score,baseline+1.15*worst+.18*away-(plan.length-opening.length)*.05-openingPenalty);
    }
    if (score>bestScore) {
      best = direction;
      bestScore = score;
    }
  }
  return best;
}

export function defensiveLooperTurn(bot:SimulationState,state:LooperState,opponents:Opponent[],fallback:Rect,
  nearest:Point|undefined,forecast:Forecast,pressureForecast?:Forecast):Direction|undefined {
  const sinceTurn = bot.lastTurnAt===null ? Infinity : bot.time-bot.lastTurnAt;
  const survive = () => passiveTargetTurn(bot.head,bot.direction,state.refuge ?? fallback,nearest,sinceTurn,forecast);
  if (!state.course && bot.time>=state.retryAt) {
    state.course = findCourse(bot,opponents);
    if (state.course) state.refuge = state.course.box;
    state.retryAt = bot.time+1.1;
  }
  const recover = () => {
    if (sinceTurn<.24 && forecast([])>=.8 && (!pressureForecast || pressureForecast([])>=.7)) return;
    return pressureForecast ? flightFrom(bot,opponents,forecast,pressureForecast) : survive();
  };
  const abandonLane = () => {
    state.course = undefined;
    state.followingTail = false;
    state.lostLaneAt = undefined;
    state.release = undefined;
    state.retryAt = bot.time+.85;
  };
  const course = state.course;
  if (!course) return recover();

  const tail = bot.distanceTravelled>=24 ? liveTailLane(bot,course.clockwise) : undefined;
  if (!course.sealed || state.lostLaneAt!==undefined || state.release) {
    const outline = tail ? sealOutline(bot,tail) : undefined;
    const aboutToSeal = tail && tail.lead<=6 && tail.gap<=.85;
    const onReturn = course.inset>0 || course.corner===course.gate;
    const enclosure = outline && aboutToSeal ? outline : !course.sealed && onReturn ? corners(course,0) : undefined;
    if (enclosure && opponents.some(({head,direction,speed})=>{
      const lead = vector[direction];
      const nearFuture = {x:head.x+lead.x*speed*.2,y:head.y+lead.y*speed*.2};
      return insideLoop(head,enclosure) || insideLoop(nearFuture,enclosure);
    })) {
      abandonLane();
      return flightFrom(bot,opponents,forecast,pressureForecast,true);
    }
    if (aboutToSeal) course.sealed = true;
  }
  const nextCorner = wrap(course.corner+1);
  const offset = wrap(course.corner-course.gate);
  // The opening has one inside return. After that we steer from the actual trail.
  const openingInset = !course.sealed && offset===0 ? laneWidth : course.inset;
  const opening = corners(course,openingInset);
  const openingDirection = directionBetween(opening[course.corner],opening[nextCorner]);
  let target = opening[course.corner];
  if (along(target,opening[nextCorner],openingDirection)>course.step*2) {
    target = defendedLane(bot,course,target,openingDirection);
  }
  const lane = course.sealed ? tail : undefined;
  if (lane) {
    state.followingTail = true;
    state.lostLaneAt = undefined;
    const normal = inwardNormal(bot.direction,course.clockwise);
    const canOpen = (normal.x===vector[lane.direction].x && normal.y===vector[lane.direction].y) &&
      !pressureForecast && !state.release && lane.distanceFromTail<5 && bot.bodyState.visualLength>=bot.bodyState.targetLength-EPSILON;
    if (canOpen) {
      // Wait for the old corner to clear, then turn around it one lane farther out.
      const heading = vector[bot.direction];
      const target = {x:lane.corner.x+heading.x*.35,y:lane.corner.y+heading.y*.35};
      const distance = along(bot.head,target,bot.direction);
      const after = distance/bot.speed;
      if (distance>0 && after<1.65 && lane.distanceFromTail<=distance-.15 &&
          forecast([{direction:lane.direction,after}])>=looperLookahead-EPSILON) {
        state.release = {target,direction:lane.direction};
      }
    }
  }
  if (state.release && pressureForecast) state.release = undefined;
  if (course.sealed && state.followingTail && !lane && !state.release) {
    state.lostLaneAt ??= bot.time;
    for (const heading of perpendicular(bot.direction)) {
      const rejoin = liveTailLane(bot,course.clockwise,heading);
      if (!rejoin || rejoin.remaining<.35 || rejoin.gap>maxTailGap) continue;
      const plan = [{direction:heading,after:0},{direction:rejoin.direction,after:rejoin.remaining/bot.speed}];
      if (forecast(plan)>=looperLookahead-EPSILON && (!pressureForecast || pressureForecast(plan)>=1.2)) return heading;
    }
    if (bot.time-state.lostLaneAt<1.6 && forecast([])>=1.1 && (!pressureForecast || pressureForecast([])>=.75)) return;
    abandonLane();
    return flightFrom(bot,opponents,forecast,pressureForecast);
  }
  const direction = state.release?.direction ?? lane?.direction ?? openingDirection;
  const distance = state.release ? along(bot.head,state.release.target,bot.direction) : lane?.remaining ?? along(bot.head,target,bot.direction);
  const after = Math.max(0,distance/bot.speed);
  const planned:PlannedTurn[] = after<looperLookahead ? [{direction,after}] : [];
  if (!lane && !state.release) {
    const following = directionBetween(opening[nextCorner],opening[wrap(nextCorner+1)]);
    const second = after+Math.max(0,along(bot.head,opening[nextCorner],direction)/bot.speed);
    if (second>after+.15 && second<looperLookahead) planned.push({direction:following,after:second});
  }
  const safe = forecast(planned);
  const pressured = pressureForecast && pressureForecast(planned)<Math.min(1.35,after+.75);
  const delayedTurnHits = after>EPSILON && after<looperDecisionInterval &&
    forecast([])<looperDecisionInterval+bot.profile.timing.minimumTurnInterval;
  if (safe<Math.min(.9,after+.6) || pressured || delayedTurnHits) {
    const evasion = flightFrom(bot,opponents,forecast,pressureForecast);
    if (evasion || safe<.32) abandonLane();
    return evasion;
  }
  if (distance>EPSILON) return;
  if (!lane && !state.release) {
    course.inset = openingInset;
    course.corner = nextCorner;
  }
  state.release = undefined;
  return direction;
}
