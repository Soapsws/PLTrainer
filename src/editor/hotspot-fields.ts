import { timingBounds, validateHotspotTimings, type Hotspot, type TimingBounds } from '../domain/model.ts';

export function setHotspotTiming(spot:Hotspot,key:'start'|'warning'|'active'|'repeat',bound:keyof TimingBounds,value:number) {
  const timing = spot[key];
  if (timing===undefined) return;
  const next = {...timingBounds(timing),[bound]:value};
  spot[key] = next.min===next.max ? next.min : next;
}

export function setHotspotRepeat(spot:Hotspot,enabled:boolean) {
  if (enabled) spot.repeat ??= Math.max(7,timingBounds(spot.warning).max+timingBounds(spot.active).max);
  else delete spot.repeat;
}

export function hotspotTimingError(spot:Hotspot) {
  try { validateHotspotTimings(spot); }
  catch (error) { return (error as Error).message; }
}
