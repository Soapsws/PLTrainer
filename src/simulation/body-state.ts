import type { Point } from '../domain/model.ts';
import type { SimulationState } from './engine.ts';

export type BodyState = {
  score: number;
  targetLength: number;
  visualLength: number;
  food: Point[];
  collectedFood: (Point & {time:number})[];
  lastPickupAt: number;
  combo: number;
  foodBoostActive: boolean;
  foodSpeed: number;
};

export function createBodyState(score: number, targetLength: number, visualLength: number, food: Point[] = []): BodyState {
  return {score, targetLength, visualLength, food: [...food], collectedFood: [], lastPickupAt: -Infinity, combo: 0, foodBoostActive: false, foodSpeed: 0};
}

export function updateFoodTick(run: SimulationState) {
  const {food} = run.profile;
  if (!food) return;
  const state = run.bodyState;
  if (run.time - state.lastPickupAt > food.comboWindowSeconds + 1e-10) state.combo = 0;
  state.foodBoostActive = state.combo >= food.comboThreshold;
  const unscaledSpeed = run.speed/run.speedMultiplier;
  const velocity = food.advanceVelocity({
    speed:unscaledSpeed,
    foodSpeed:state.foodSpeed,
    rubbingSpeed:run.rubbing?.speed ?? unscaledSpeed,
    combo:state.foodBoostActive,
  });
  run.speed = (run.manualBoost && run.rubbing ? run.rubbing.speed : velocity.speed)*run.speedMultiplier;
  state.foodSpeed = velocity.foodSpeed;
  const pickupRadiusSquared = food.pickupRadius**2;
  state.food = state.food.filter(point => {
    const dx = run.head.x-point.x, dy = run.head.y-point.y;
    if (dx*dx+dy*dy >= pickupRadiusSquared) return true;
    state.collectedFood.push({...point,time:run.time});
    state.combo = run.time - state.lastPickupAt < food.comboWindowSeconds - 1e-10 ? state.combo + 1 : 0;
    state.lastPickupAt = run.time;
    state.score += food.scorePerPickup;
    state.targetLength = run.profile.growth.lengthForScore(state.score);
    return false;
  });
}
