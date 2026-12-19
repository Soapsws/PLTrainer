import { defaultTraceDifficulty, directionBetween, vector, type Point, type Rect, type TraceDifficulty } from '../domain/model.ts';

const preferredSpacing = .05;
const maxTargetSamples = 4096;
const finishProgressTolerance = 1;
const distanceEpsilon = 1e-10;
const grading: Record<TraceDifficulty,{fullCredit:number;zeroCredit:number;missWeight:number}> = {
  easy:{fullCredit:.04,zeroCredit:.145,missWeight:1},
  medium:{fullCredit:.022,zeroCredit:.11,missWeight:1},
  hard:{fullCredit:.006,zeroCredit:.045,missWeight:1},
  pro:{fullCredit:0,zeroCredit:.034,missWeight:1.3},
};

export function traceScoringVersion(difficulty:TraceDifficulty = defaultTraceDifficulty):number {
  return difficulty==='medium' ? 8 : 7;
}

type PathSample = Point & { direction:Point };
export type TraceRun = {
  points: Point[];
  endpoint: Rect;
  traveledPath: Point[];
  spacing: number;
  target: PathSample[];
  lastLegStart: number;
  lastLegDirection: Point;
  grading: (typeof grading)[TraceDifficulty];
  samplesTaken: number;
  prefixCredit: Float64Array;
  liveAccuracy: number | null;
  livePrefix: number;
  minimumPrefix: number;
};

export function startTrace(points:Point[], endpoint:Rect, difficulty:TraceDifficulty = defaultTraceDifficulty):TraceRun {
  const lengths = points.slice(1).map((point,index)=>Math.hypot(point.x-points[index].x,point.y-points[index].y));
  const length = lengths.reduce((total,segmentLength)=>total+segmentLength,0);
  const sampleCount = Math.min(maxTargetSamples,Math.ceil(length/preferredSpacing));
  const spacing = length/sampleCount;
  const target:PathSample[] = [];
  let segment = 0, segmentStart = 0;
  for (let index=0; index<sampleCount; index++) {
    const distance = (index+.5)*spacing;
    while (distance>segmentStart+lengths[segment]) segmentStart += lengths[segment++];
    const a = points[segment], b = points[segment+1];
    const direction = {x:(b.x-a.x)/lengths[segment],y:(b.y-a.y)/lengths[segment]};
    target.push({
      x:a.x+(distance-segmentStart)*direction.x,
      y:a.y+(distance-segmentStart)*direction.y,
      direction,
    });
  }
  return {
    points,endpoint,traveledPath:[points[0]],spacing,target,lastLegStart:length-lengths.at(-1)!,
    lastLegDirection:vector[directionBetween(points.at(-2)!,points.at(-1)!)],
    grading:grading[difficulty],samplesTaken:0,
    prefixCredit:new Float64Array(sampleCount+1),liveAccuracy:null,livePrefix:0,minimumPrefix:0,
  };
}

/** Cardinal motion only needs the start, executed corners, and the final head position. */
export function recordTracePoint(path:Point[], point:Point) {
  const previous = path.at(-1)!;
  if (point.x !== previous.x || point.y !== previous.y) path.push({...point});
}

function matchCredit(trace:TraceRun, sample:PathSample, x:number, y:number, dx:number, dy:number) {
  const {fullCredit,zeroCredit} = trace.grading;
  const {direction} = sample;
  const alignment = direction.x*dx+direction.y*dy;
  if (alignment<0) return 0;

  const offsetX = x-sample.x, offsetY = y-sample.y;
  const sideways = Math.abs(offsetY*direction.x-offsetX*direction.y);
  // Midpoint samples can be half a sample apart along the same line after a detour.
  const along = Math.max(0,Math.abs(offsetX*direction.x+offsetY*direction.y) -
    (alignment>0 ? trace.spacing/2 : 0));
  if (sideways>=zeroCredit || along>=zeroCredit) return 0;
  const excess = Math.max(0,Math.hypot(sideways,along)-fullCredit);
  return Math.max(0,1-(excess/(zeroCredit-fullCredit))**2);
}

function matchSample(trace:TraceRun, x:number, y:number, dx:number, dy:number) {
  trace.samplesTaken++;
  const end = trace.points.at(-1)!;
  const direction = trace.lastLegDirection;
  const remaining = (end.x-x)*direction.x+(end.y-y)*direction.y;
  const sideways = (y-end.y)*direction.x-(x-end.x)*direction.y;
  let matchThrough = trace.target.length;
  if (trace.livePrefix*trace.spacing+finishProgressTolerance>=trace.lastLegStart &&
      dx*direction.x+dy*direction.y>0 && Math.abs(sideways)<finishProgressTolerance) {
    // Account for visible progress along the final straight, even when a shorter
    // prefix could conceal missed samples by yielding a higher live percentage.
    const remainingSamples = Math.max(0,Math.floor(remaining/trace.spacing+.5-distanceEpsilon));
    trace.minimumPrefix = Math.max(trace.minimumPrefix,trace.target.length-remainingSamples);
    if (trace.minimumPrefix*trace.spacing>=trace.lastLegStart) {
      // Keep the last samples available until the player reaches them. The extra
      // sample allows for the two midpoint lattices being out of phase.
      matchThrough = Math.min(matchThrough,trace.minimumPrefix+1);
    }
  }
  let diagonal = 0, left = 0, bestLive = 0, bestPrefix = trace.minimumPrefix;
  // Weighted longest common subsequence. Skip either sample, or pair them once.
  // The prior row at index-1 is the only state that can add this pair.
  for (let index=1; index<trace.prefixCredit.length; index++) {
    const above = trace.prefixCredit[index];
    const credit = index<=matchThrough ? matchCredit(trace,trace.target[index-1],x,y,dx,dy) : 0;
    const matched = Math.max(above,left,diagonal+credit);
    trace.prefixCredit[index] = matched;
    if (index>=trace.minimumPrefix && (matched>left || index===trace.minimumPrefix)) {
      const accuracy = 200*matched/(trace.samplesTaken+index);
      if (accuracy>bestLive) {
        bestLive = accuracy;
        bestPrefix = index;
      }
    }
    left = matched;
    diagonal = above;
  }
  trace.liveAccuracy = bestLive;
  trace.livePrefix = bestPrefix;
}

export function sampleTrace(trace:TraceRun, from:Point, to:Point, distanceBefore:number, distanceMoved:number) {
  if (distanceMoved<=0) return;
  const dx = to.x-from.x, dy = to.y-from.y;
  for (let distance=(trace.samplesTaken+.5)*trace.spacing;
       distance<=distanceBefore+distanceMoved+distanceEpsilon;
       distance=(trace.samplesTaken+.5)*trace.spacing) {
    const fraction = Math.max(0,Math.min(1,(distance-distanceBefore)/distanceMoved));
    matchSample(trace,from.x+dx*fraction,from.y+dy*fraction,dx,dy);
  }
}

function weightedAccuracy(trace:TraceRun, credit:number, total:number) {
  // Weight missed credit across the route, including short legs and detours.
  return 100*credit/(credit + (total-credit)*trace.grading.missWeight);
}

export function liveTraceAccuracy(trace:TraceRun) {
  return trace.liveAccuracy === null ? null : weightedAccuracy(trace,trace.liveAccuracy,100);
}

export function traceAccuracy(trace:TraceRun) {
  return weightedAccuracy(trace,2*trace.prefixCredit[trace.target.length],trace.samplesTaken+trace.target.length);
}
