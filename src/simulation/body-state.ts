import type { Point } from '../domain/model.ts';
import type { SimulationState } from './engine.ts';

export type BodyState = {
  score: number;
  targetLength: number;
  visualLength: number;
  food: Point[];
  lastPickupAt: number;
  combo: number;
  foodBoostActive: boolean;
  foodSpeed: number;
};

export function createBodyState(score: number, targetLength: number, visualLength: number, food: Point[] = []): BodyState {
  return {score, targetLength, visualLength, food: [...food], lastPickupAt: -Infinity, combo: 0, foodBoostActive: false, foodSpeed: 0};
}

export function updateFoodTick(run: SimulationState) {
  const {food} = run.profile;
  if (!food) return;
  const state = run.bodyState;
  if (run.time - state.lastPickupAt > food.comboWindowSeconds + 1e-10) state.combo = 0;
  state.foodBoostActive = state.combo >= food.comboThreshold;
  const velocity = food.advanceVelocity({
    speed:run.speed,
    foodSpeed:state.foodSpeed,
    rubbingSpeed:run.rubbing?.speed ?? run.speed,
    rubDistance:run.activeBoost?.distance ?? null,
    combo:state.foodBoostActive,
  });
  run.speed = velocity.speed;
  state.foodSpeed = velocity.foodSpeed;
  state.food = state.food.filter(point => {
    if (Math.hypot(run.head.x - point.x, run.head.y - point.y) >= food.pickupRadius) return true;
    state.combo = run.time - state.lastPickupAt < food.comboWindowSeconds - 1e-10 ? state.combo + 1 : 0;
    state.lastPickupAt = run.time;
    state.score += food.scorePerPickup;
    state.targetLength = run.profile.growth.lengthForScore(state.score);
    return false;
  });
}
