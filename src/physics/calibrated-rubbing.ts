import { clientCoordinatesPerWorldUnit } from './world-units.ts';

export const rubbingCalibration = {
  intervalSeconds: 1/30,
  baseSpeed: 1.50,
  speedAtFullCharge: 4.20,
  radius: .80,
  maximumChargeIncrement: 1/9,
  chargeCoefficient: 16/81,
  distanceExponent: 2,
  chargeRetention: .95,
  fullRubGain: 1 / 120,
  coastDecay: 1 / 150,
  eatingRate: 0.43 / 254 * clientCoordinatesPerWorldUnit,
} as const;

export type RubbingState = {
  charge: number;
  speed: number;
};

export function advanceRubbing(state: RubbingState, distance: number | null, eatenLength = 0) {
  const c = rubbingCalibration;
  if (distance !== null && distance >= 0 && distance < c.radius) {
    const increment = c.chargeCoefficient * (1-distance/c.radius) ** c.distanceExponent;
    state.charge = Math.min(1,state.charge + Math.min(c.maximumChargeIncrement,increment));
  } else {
    state.charge *= c.chargeRetention;
  }

  const rubGain = state.charge * c.fullRubGain;
  const eatingGain = 1 - Math.exp(-c.eatingRate * eatenLength);
  const gain = Math.max(rubGain, eatingGain);
  const decay = eatenLength > 0 ? 0 : (1 - state.charge) * c.coastDecay;

  const speedBelowMaximum = c.speedAtFullCharge - state.speed;
  const speedAboveBase = state.speed - c.baseSpeed;
  state.speed += gain * speedBelowMaximum - decay * speedAboveBase;
}
