import type { Point } from '../domain/model.ts';
import type { SimulationState } from './engine.ts';

export type BodyState = {
  score: number;
  targetLength: number;
  visualLength: number;
  food: Point[];
  collectedFood: (Point & {time:number})[];
  pendingFoodLength: number;
  grownFoodLength: number;
};

export function createBodyState(score: number, targetLength: number, food: Point[] = []): BodyState {
  return {
    score,
    targetLength,
    visualLength: 0,
    food: [...food],
    collectedFood: [],
    pendingFoodLength: 0,
    grownFoodLength: 0,
  };
}

export function updateFoodTick(run: SimulationState) {
  const {food} = run.profile;
  if (!food) return;
  const state = run.bodyState;
  const pickupRadiusSquared = food.pickupRadius**2;
  state.food = state.food.filter(point => {
    const dx = run.head.x-point.x, dy = run.head.y-point.y;
    if (dx*dx+dy*dy >= pickupRadiusSquared) return true;
    state.collectedFood.push({...point,time:run.time});
    const previousLength = state.targetLength;
    state.score += food.scorePerPickup;
    state.targetLength = run.profile.growth.lengthForScore(state.score);
    state.pendingFoodLength += state.targetLength - previousLength;
    return false;
  });
}
