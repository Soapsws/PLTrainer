import type { Point } from '../domain/model.ts';
import { dalraeUnits, dalraeWorldCandidates } from '../physics/reference.ts';
import type { SimulationState } from './engine.ts';

export type ReferenceTickState = {
  score: number;
  targetLength: number;
  visualLength: number;
  food: Point[];
  lastPickupAt: number;
  combo: number;
  foodBoostActive: boolean;
};

export function createReferenceTickState(score: number, targetLength: number, visualLength: number, food: Point[] = []): ReferenceTickState {
  return {score, targetLength, visualLength, food: [...food], lastPickupAt: -Infinity, combo: 0, foodBoostActive: false};
}

export function growReferenceBody(state: ReferenceTickState, distance: number) {
  state.visualLength = Math.min(state.targetLength, state.visualLength + distance);
}

export function updatePhysicsTick(run: SimulationState) {
  const {tick} = run.profile;
  if (!tick) return;
  const state = run.referenceTick;
  if (run.time - state.lastPickupAt > tick.foodComboWindowSeconds + 1e-10) state.combo = 0;
  state.foodBoostActive = state.combo >= tick.foodComboThreshold;
  run.speed = tick.advanceSpeed(run.speed, run.activeBoost?.distance ?? null, state.foodBoostActive);
  state.food = state.food.filter(point => {
    if (Math.hypot(run.head.x - point.x, run.head.y - point.y) >= dalraeWorldCandidates.foodRadius) return true;
    state.combo = run.time - state.lastPickupAt < tick.foodComboWindowSeconds - 1e-10 ? state.combo + 1 : 0;
    state.lastPickupAt = run.time;
    state.score += dalraeUnits.foodScore;
    state.targetLength = run.profile.dimensions.lengthForScore(state.score);
    return false;
  });
}
