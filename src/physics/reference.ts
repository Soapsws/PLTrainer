import { clientCoordinatesPerWorldUnit, referenceServerCoordinatesPerWorldUnit } from './world-units.ts';

/** Dalrae1/Powerline.io, commit 166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff.
 * Server constants are converted to trainer world units and seconds at the boundary.
 */
export const dalraeUnits = {
  serverUnitsPerWorldUnit: referenceServerCoordinatesPerWorldUnit,
  clientUnitsPerWorldUnit: clientCoordinatesPerWorldUnit,
  updateSeconds: 0.1,
  movementMultiplierPerUpdate: 3,
  baseSpeedCoefficient: 0.25,
  rubCap: 200,
  comboCap: 255,
  rubIncrement: 3,
  comboIncrement: 2,
  decay: 1,
  rubRadiusServerUnits: 4,
  defaultLengthServerUnits: 10,
  foodLengthServerUnits: 1.5,
  foodScore: 10,
  foodRadiusServerUnits: 3,
  foodComboWindowSeconds: 0.5,
  foodComboThreshold: 5,
  defaultZoom: 2,
  minimumZoom: 1.5,
  zoomLengthSpanServerUnits: 100,
} as const;

const toWorld = (serverUnits: number) => serverUnits / dalraeUnits.serverUnitsPerWorldUnit;
const speedScale = dalraeUnits.movementMultiplierPerUpdate / (dalraeUnits.serverUnitsPerWorldUnit * dalraeUnits.updateSeconds);
const speedPerPoint = speedScale / 1000;
const baseSpeed = dalraeUnits.baseSpeedCoefficient * speedScale;

export const dalraeWorldCandidates = {
  baseSpeed,
  rubbingSpeedCeiling: baseSpeed + dalraeUnits.rubCap * speedPerPoint,
  foodBoostSpeedCeiling: baseSpeed + dalraeUnits.comboCap * speedPerPoint,
  rubbingRadius: toWorld(dalraeUnits.rubRadiusServerUnits),
  defaultLength: toWorld(dalraeUnits.defaultLengthServerUnits),
  foodLengthIncrement: toWorld(dalraeUnits.foodLengthServerUnits),
  foodRadius: toWorld(dalraeUnits.foodRadiusServerUnits),
  zoomLengthSpan: toWorld(dalraeUnits.zoomLengthSpanServerUnits),
} as const;

/** Dalrae scores growth above the spawn body, with ten points per default food. */
export function referenceScoreForLength(length: number): number {
  return (length - dalraeWorldCandidates.defaultLength) / dalraeWorldCandidates.foodLengthIncrement * dalraeUnits.foodScore;
}

export function referenceLengthForScore(score: number): number {
  return dalraeWorldCandidates.defaultLength + score / dalraeUnits.foodScore * dalraeWorldCandidates.foodLengthIncrement;
}

export function referenceRubIncrement(distance: number): number {
  const serverDistance = distance * dalraeUnits.serverUnitsPerWorldUnit;
  if (serverDistance >= dalraeUnits.rubRadiusServerUnits) return 0;
  return dalraeUnits.rubIncrement * (5 - Math.max(serverDistance, 1)) / 4;
}

export function referenceSpeedAfterTick(speed: number, rubDistance: number | null, combo: boolean): number {
  let extra = Math.max(0, (speed - baseSpeed) / speedPerPoint);
  const rubbing = rubDistance !== null && rubDistance < dalraeWorldCandidates.rubbingRadius;
  if (rubbing) {
    const increment = referenceRubIncrement(rubDistance);
    if (extra + increment <= dalraeUnits.rubCap + 1e-9) extra += increment;
  }
  if (combo && extra < dalraeUnits.comboCap) {
    extra = Math.min(dalraeUnits.comboCap, extra + dalraeUnits.comboIncrement);
  } else if (!combo && !rubbing) {
    extra = Math.max(0, extra - dalraeUnits.decay);
  }
  return baseSpeed + extra * speedPerPoint;
}

export function referenceThickness(length: number): number {
  const lengthClient = (length - dalraeWorldCandidates.defaultLength) * dalraeUnits.clientUnitsPerWorldUnit;
  return Math.min(8, 2.5 + lengthClient / 1000) / dalraeUnits.clientUnitsPerWorldUnit;
}

export function referenceZoom(length: number, viewport: {width: number; height: number}): number {
  const progress = Math.max(0, Math.min(1, (length - dalraeWorldCandidates.defaultLength) / dalraeWorldCandidates.zoomLengthSpan));
  const zoom = dalraeUnits.defaultZoom + (dalraeUnits.minimumZoom - dalraeUnits.defaultZoom) * progress;
  return dalraeUnits.clientUnitsPerWorldUnit * zoom * 0.92 * Math.max(viewport.height / 850, viewport.width / 1500);
}
