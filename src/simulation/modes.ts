import { defaultTraceDifficulty, directionBetween, hotspotBounds, vector, type Direction, type Hotspot, type Point, type Rect, type TraceDifficulty } from '../domain/model.ts';
import { segmentRectFraction } from '../physics/geometry.ts';

const timeEpsilon = 1e-10;

export function hotspotPhase(spot: Hotspot, time: number) {
  if (time + timeEpsilon < spot.start) return {kind:'idle' as const, progress:0, next:spot.start};
  const cycle = spot.repeat ? Math.floor((time - spot.start + timeEpsilon) / spot.repeat) : 0;
  const start = spot.start + cycle * (spot.repeat ?? 0);
  const lethal = start + spot.warning;
  const end = lethal + spot.active;
  if (time + timeEpsilon < lethal) {
    return {kind:'warning' as const, progress:Math.max(0,(time-start)/spot.warning), next:lethal};
  }
  if (time + timeEpsilon < end) return {kind:'active' as const, progress:1, next:end};
  return {kind:'idle' as const, progress:0, next:spot.repeat ? start + spot.repeat : Infinity};
}

/** Inclusive contact with the same square shown by the warning bloom. */
export function hotspotContact(from: Point, to: Point, spot: Hotspot):number|null {
  return segmentRectFraction(from,to,hotspotBounds(spot));
}

const fullPenaltyDistance = 1;
const fullCreditDistances: Record<TraceDifficulty,number> = {easy:.20,medium:.10,hard:.05,pro:0};

type TraceSegment = {start:Point; end:Point; direction:Direction; startDistance:number};
type TraceOverlap = {segment:number; enter:number; exit:number; targetDistanceAtOrigin:number; offset:number};

export type TraceRun = {
  points: Point[];
  endpoint: Rect;
  traveledPath: Point[];
  segments: TraceSegment[];
  length: number;
  fullCreditDistance: number;
  earnedLength: number;
  unmatchedLength: number;
  targetProgress: number;
  segmentIndex: number;
};

export function startTrace(points:Point[], endpoint:Rect, difficulty:TraceDifficulty = defaultTraceDifficulty):TraceRun {
  let length = 0;
  const segments = points.slice(1).map((end,index)=>{
    const start = points[index];
    const segment = {start,end,direction:directionBetween(start,end),startDistance:length};
    length += Math.abs(end.x-start.x) + Math.abs(end.y-start.y);
    return segment;
  });
  return {
    points,endpoint,traveledPath:[points[0]],segments,length,fullCreditDistance:fullCreditDistances[difficulty],
    earnedLength:0,unmatchedLength:0,targetProgress:0,segmentIndex:0,
  };
}

/** Cardinal motion only needs the start, executed corners, and the final head position. */
export function recordTracePoint(path:Point[], point:Point) {
  const previous = path.at(-1)!;
  if (point.x !== previous.x || point.y !== previous.y) path.push({...point});
}

export function matchTraceMovement(trace:TraceRun, from:Point, to:Point) {
  const direction = directionBetween(from,to);
  const heading = vector[direction];
  const axis = heading.x ? 'x' : 'y';
  const crossAxis = axis === 'x' ? 'y' : 'x';
  const distanceMoved = (to[axis]-from[axis])*heading[axis];
  if (distanceMoved <= 0) return;

  const overlaps:TraceOverlap[] = [];
  for (let i = trace.segmentIndex; i < trace.segments.length; i++) {
    const segment = trace.segments[i];
    if (segment.direction !== direction) continue;
    const offset = Math.abs(from[crossAxis]-segment.start[crossAxis]);
    if (offset >= fullPenaltyDistance) continue;
    const start = (segment.start[axis]-from[axis])*heading[axis];
    const end = (segment.end[axis]-from[axis])*heading[axis];
    const targetDistanceAtOrigin = segment.startDistance-start;
    const enter = Math.max(0,start,trace.targetProgress-targetDistanceAtOrigin);
    const exit = Math.min(distanceMoved,end);
    if (enter < exit) overlaps.push({segment:i,enter,exit,targetDistanceAtOrigin,offset});
  }

  // For cardinal movement, perpendicular error is constant over each overlap.
  // Sweep interval boundaries so a frame split cannot change how much of a segment earns credit.
  for (let distance = 0; distance < distanceMoved;) {
    let next = distanceMoved;
    let match:TraceOverlap|undefined;
    for (const overlap of overlaps) {
      if (overlap.segment < trace.segmentIndex || overlap.exit <= distance) continue;
      if (overlap.enter > distance) {
        next = Math.min(next,overlap.enter);
      } else {
        next = Math.min(next,overlap.exit);
        if (!match || overlap.offset < match.offset) match = overlap;
      }
    }
    const length = next-distance;
    if (match) {
      const excessDistance = Math.max(0,match.offset-trace.fullCreditDistance);
      const falloff = excessDistance / (fullPenaltyDistance-trace.fullCreditDistance);
      trace.earnedLength += length * (1-falloff**2);
      // Advancing past a gap leaves that target distance unearned, even if revisited later.
      trace.targetProgress = Math.max(trace.targetProgress,Math.min(trace.length,match.targetDistanceAtOrigin+next));
      trace.segmentIndex = match.segment;
    } else {
      trace.unmatchedLength += length;
    }
    distance = next;
  }
}

export function liveTraceAccuracy(trace:TraceRun) {
  const comparedLength = trace.targetProgress + trace.unmatchedLength;
  return comparedLength ? Math.min(100,100 * trace.earnedLength / comparedLength) : null;
}

export function traceAccuracy(trace:TraceRun) {
  const comparedLength = trace.length + trace.unmatchedLength;
  return comparedLength ? Math.min(100,100 * trace.earnedLength / comparedLength) : 0;
}
