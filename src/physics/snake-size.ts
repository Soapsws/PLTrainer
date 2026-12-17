import { clientCoordinatesPerWorldUnit } from './world-units.ts';

const minimumLength = 2;
const lengthPerPickup = .3;
const pointsPerPickup = 10;
const spawnWidthClient = 2.5;
const maximumWidthClient = 8;
const widthPerClientLength = .001;

export function lengthForScore(score:number) {
  return minimumLength+score/pointsPerPickup*lengthPerPickup;
}

export function thicknessForLength(length:number) {
  const addedLengthClient = (length-minimumLength)*clientCoordinatesPerWorldUnit;
  return Math.min(maximumWidthClient,spawnWidthClient+addedLengthClient*widthPerClientLength)/clientCoordinatesPerWorldUnit;
}

export const minSnakeThickness = thicknessForLength(lengthForScore(0));
export const maxSnakeThickness = maximumWidthClient/clientCoordinatesPerWorldUnit;
