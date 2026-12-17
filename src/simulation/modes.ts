import { hotspotBounds, type Hotspot, type Point } from '../domain/model.ts';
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
