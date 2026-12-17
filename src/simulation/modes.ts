import { hotspotBounds, timingBounds, type Hotspot, type HotspotTiming, type Point } from '../domain/model.ts';
import { segmentRectFraction } from '../physics/geometry.ts';

const timeEpsilon = 1e-10;

export type HotspotSchedule = {
  spot:Hotspot;
  start:number;
  warning:number;
  lethal:number;
  end:number;
  repeatAt:number;
  random:()=>number;
};

function sample(timing:HotspotTiming,random:()=>number):number {
  const {min,max} = timingBounds(timing);
  return min===max ? min : min+(max-min)*random();
}

function hotspotCycle(spot:Hotspot,start:number,random:()=>number) {
  const warning = sample(spot.warning,random);
  const lethal = start+warning;
  const end = lethal+sample(spot.active,random);
  const repeatAt = spot.repeat===undefined ? Infinity : Math.max(end,start+sample(spot.repeat,random));
  return {start,warning,lethal,end,repeatAt};
}

export function createHotspotSchedule(spot:Hotspot,random:()=>number = Math.random):HotspotSchedule {
  return {spot,random,...hotspotCycle(spot,sample(spot.start,random),random)};
}

export function advanceHotspotSchedule(schedule:HotspotSchedule,time:number) {
  while (Number.isFinite(schedule.repeatAt) && time+timeEpsilon>=schedule.repeatAt) {
    Object.assign(schedule,hotspotCycle(schedule.spot,schedule.repeatAt,schedule.random));
  }
}

export function hotspotPhase(schedule:HotspotSchedule,time:number) {
  const {start,warning,lethal,end,repeatAt} = schedule;
  if (time+timeEpsilon<start) return {kind:'idle' as const,progress:0,next:start};
  if (time+timeEpsilon<lethal) {
    return {kind:'warning' as const,progress:Math.max(0,(time-start)/warning),next:lethal};
  }
  if (time+timeEpsilon<end) return {kind:'active' as const,progress:1,next:end};
  return {kind:'idle' as const,progress:0,next:repeatAt};
}

/** Inclusive contact with the same square shown by the warning bloom. */
export function hotspotContact(from:Point,to:Point,spot:Hotspot):number|null {
  return segmentRectFraction(from,to,hotspotBounds(spot));
}
