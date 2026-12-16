import type { Direction } from '../domain/model.ts';
import type { GrowthLengths } from './profile.ts';

export function resolveCardinalTurn(current:Direction, requested:Direction):Direction {
  const currentHorizontal = current==='left' || current==='right';
  const requestedHorizontal = requested==='left' || requested==='right';
  return currentHorizontal===requestedHorizontal ? current : requested;
}

export function growWithTravel({visualLength,targetLength}:GrowthLengths,distance:number) {
  return Math.min(targetLength,visualLength+distance);
}

export function tailTravelAfterGrowth({visualLength,targetLength}:GrowthLengths,distance:number) {
  return Math.max(0,distance-(targetLength-visualLength));
}
