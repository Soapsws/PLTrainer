/**
 * Growth-free rubbing fit from the December 16, 2026 telemetry trials.
 * See CALIBRATION.md for unit conversion, validation, and limitations.
 */
export const rubbingCalibration = {
  intervalSeconds: 1/30,
  baseSpeed: 1.50,
  speedAtFullCharge: 4.20,
  boostSpeed: 2.70,
  radius: .80,
  maximumChargeIncrement: 1/9,
  chargeCoefficient: 16/81,
  distanceExponent: 2,
  chargeRetention: .95,
  accelerationResponse: 1/120,
  decelerationResponse: 1/150,
} as const;

export type RubbingState = {charge:number; speed:number; targetSpeed:number};

export function advanceRubbing(state:RubbingState, distance:number|null) {
  const c = rubbingCalibration;
  if (distance !== null && distance >= 0 && distance < c.radius) {
    const increment = c.chargeCoefficient * (1-distance/c.radius) ** c.distanceExponent;
    state.charge = Math.min(1,state.charge + Math.min(c.maximumChargeIncrement,increment));
  } else {
    state.charge *= c.chargeRetention;
  }
  state.targetSpeed = c.baseSpeed+c.boostSpeed*state.charge;
  const response = state.targetSpeed >= state.speed ? c.accelerationResponse : c.decelerationResponse;
  state.speed += response*(state.targetSpeed-state.speed);
}
