import { defaultTraceDifficulty, hotspotBounds, type Hotspot, type Point, type Rect, type TraceDifficulty } from '../domain/model.ts';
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

const sampleSpacing = .05;
const fullPenaltyDistance = 1;
const fullCreditDistances: Record<TraceDifficulty,number> = {easy:.20,medium:.10,hard:.05,pro:0};

export type TraceRun = {
  points: Point[];
  endpoint: Rect;
  traveledPath: Point[];
  traveledLength: number;
  lengths: number[];
  length: number;
  sampleCount: number;
  fullCreditDistance: number;
  samplesTaken: number;
  earned: number;
  segment: number;
  segmentStart: number;
};

export function startTrace(points:Point[], endpoint:Rect, difficulty:TraceDifficulty = defaultTraceDifficulty):TraceRun {
  const lengths = points.slice(1).map((p,i)=>Math.hypot(p.x-points[i].x,p.y-points[i].y));
  const length = lengths.reduce((sum,value)=>sum+value,0);
  return {
    points,endpoint,traveledPath:[points[0]],traveledLength:0,lengths,length,
    sampleCount:Math.ceil(length/sampleSpacing),fullCreditDistance:fullCreditDistances[difficulty],
    samplesTaken:0,earned:0,segment:0,segmentStart:0,
  };
}

/** Cardinal motion only needs the start, executed corners, and the final head position. */
export function recordTracePoint(path:Point[], point:Point) {
  const previous = path.at(-1)!;
  if (point.x !== previous.x || point.y !== previous.y) path.push({...point});
}

export function sampleTrace(trace:TraceRun, from:Point, to:Point, distanceBefore:number, distanceMoved:number) {
  if (distanceMoved <= 0) return;
  trace.traveledLength = distanceBefore + distanceMoved;
  const spacing = trace.length / trace.sampleCount;
  // Pair positions at equal distances traveled, independent of timestamps.
  for (; trace.samplesTaken < trace.sampleCount; trace.samplesTaken++) {
    const distance = (trace.samplesTaken + .5) * spacing;
    if (distance > distanceBefore + distanceMoved + timeEpsilon) break;
    while (distance > trace.segmentStart + trace.lengths[trace.segment]) {
      trace.segmentStart += trace.lengths[trace.segment++];
    }
    const a = trace.points[trace.segment], b = trace.points[trace.segment+1];
    const u = (distance - trace.segmentStart) / trace.lengths[trace.segment];
    const v = Math.max(0,Math.min(1,(distance-distanceBefore)/distanceMoved));
    const x = (from.x + (to.x-from.x)*v) - (a.x + (b.x-a.x)*u);
    const y = (from.y + (to.y-from.y)*v) - (a.y + (b.y-a.y)*u);
    const excessDistance = Math.max(0,Math.hypot(x,y) - trace.fullCreditDistance);
    const falloff = excessDistance / (fullPenaltyDistance - trace.fullCreditDistance);
    trace.earned += Math.max(0,1 - falloff ** 2);
  }
}

export function liveTraceAccuracy(trace:TraceRun) {
  return trace.samplesTaken ? 100 * trace.earned / trace.samplesTaken : null;
}

export function traceAccuracy(trace:TraceRun) {
  const comparedLength = Math.max(trace.length,trace.traveledLength);
  return trace.sampleCount ? 100 * (trace.earned / trace.sampleCount) * (trace.length / comparedLength) : 0;
}
