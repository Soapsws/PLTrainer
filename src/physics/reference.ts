/**
 * Independent, normalized hypotheses derived from Dalrae1/Powerline.io at
 * commit 166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff (2026-06-30).
 * These are secondary evidence, not copied game logic or calibration.
 *
 * Source files: PowerlineServer.js, modules/{Server,Snake,Food}.js,
 * webserver/codenzi/{Grid,Snake,Network}.js.
 */
export const dalraeUnits = {
  serverUnitsPerGridInterval: 5, // 50 client grid units / 10 client units per server unit
  updateSeconds: 0.1,
  movementMultiplierPerUpdate: 3,
  baseSpeedCoefficient: 0.25,
  maxRubSpeedCoefficient: 0.2,
  maxFoodBoostCoefficient: 0.255,
  maxRubCoefficientIncrementPerUpdate: 0.003,
  decayCoefficientPerUpdate: 0.001,
  rubRadiusServerUnits: 4,
  defaultLengthServerUnits: 10,
  foodLengthIncrementServerUnits: 1.5,
  minimumClientStrokeWidth: 2.5,
  maximumClientStrokeWidth: 8,
  clientWidthGainPerClientLength: 1 / 1000,
  clientUnitsPerGridInterval: 50,
  minimumLengthZoom: 1.4,
  longLengthZoom: 1,
  zoomLengthSpanServerUnits: 100,
} as const;

export const dalraeWorldCandidates = {
  baseSpeed: dalraeUnits.baseSpeedCoefficient * dalraeUnits.movementMultiplierPerUpdate / dalraeUnits.updateSeconds / dalraeUnits.serverUnitsPerGridInterval,
  rubbingSpeedCeiling: (dalraeUnits.baseSpeedCoefficient + dalraeUnits.maxRubSpeedCoefficient) * dalraeUnits.movementMultiplierPerUpdate / dalraeUnits.updateSeconds / dalraeUnits.serverUnitsPerGridInterval,
  foodBoostSpeedCeiling: (dalraeUnits.baseSpeedCoefficient + dalraeUnits.maxFoodBoostCoefficient) * dalraeUnits.movementMultiplierPerUpdate / dalraeUnits.updateSeconds / dalraeUnits.serverUnitsPerGridInterval,
  rubbingRadius: dalraeUnits.rubRadiusServerUnits / dalraeUnits.serverUnitsPerGridInterval,
  defaultLength: dalraeUnits.defaultLengthServerUnits / dalraeUnits.serverUnitsPerGridInterval,
  foodLengthIncrement: dalraeUnits.foodLengthIncrementServerUnits / dalraeUnits.serverUnitsPerGridInterval,
  zoomLengthSpan: dalraeUnits.zoomLengthSpanServerUnits / dalraeUnits.serverUnitsPerGridInterval,
} as const;

/** Relative speed changes avoid treating the conflicting spatial speed scale as calibrated. */
export function referenceRateNormalizedToBase(baseWorldSpeed:number) {
  return {
    maximumRubAcceleration: baseWorldSpeed * (dalraeUnits.maxRubCoefficientIncrementPerUpdate / dalraeUnits.baseSpeedCoefficient) / dalraeUnits.updateSeconds,
    decay: baseWorldSpeed * (dalraeUnits.decayCoefficientPerUpdate / dalraeUnits.baseSpeedCoefficient) / dalraeUnits.updateSeconds,
  };
}

/** Relative width/zoom curves anchored to our measured minimum values. */
export function referenceThicknessRatio(length:number,minimumLength:number) {
  const extraWorld=Math.max(0,length-minimumLength);
  const referenceWidth=Math.min(dalraeUnits.maximumClientStrokeWidth,
    dalraeUnits.minimumClientStrokeWidth + extraWorld * dalraeUnits.clientUnitsPerGridInterval * dalraeUnits.clientWidthGainPerClientLength);
  return referenceWidth/dalraeUnits.minimumClientStrokeWidth;
}
export function referenceZoomRatio(length:number,minimumLength:number) {
  const progress=Math.max(0,Math.min(1,(length-minimumLength)/dalraeWorldCandidates.zoomLengthSpan));
  const zoom=dalraeUnits.minimumLengthZoom+(dalraeUnits.longLengthZoom-dalraeUnits.minimumLengthZoom)*progress;
  return zoom/dalraeUnits.minimumLengthZoom;
}
