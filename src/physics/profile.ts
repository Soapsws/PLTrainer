import { calibratedProfileId, dalraeProfileId, type PhysicsProfileId, type Direction, type Obstacle, type Point, type Rect, type RunConfig } from '../domain/model.ts';
import { dalraeProfile } from './dalrae-profile.ts';
import { calibratedProfile } from './calibrated-profile.ts';
import type { RubbingState } from './calibrated-rubbing.ts';

export const physicsProfileNames: Record<PhysicsProfileId,string> = {
  [calibratedProfileId]:'Calibrated rubbing v1',
  [dalraeProfileId]:'Dalrae reference',
};

export type Motion = { from: Point; to: Point };
export type Hit = { fraction: number; kind: 'death' | 'completed'; detail: string };
export type BoostSource = { kind: 'obstacle' | 'boundary'; id: string; point: Point; distance: number };
export type CornerEligibility = (head:Point, start:Point, end:Point, heading:Direction)=>boolean;
export type Viewport = {width:number;height:number};
export type FoodVelocity = {speed:number;foodSpeed:number};
export type FoodVelocityInput = FoodVelocity & {rubbingSpeed:number;rubDistance:number|null;combo:boolean};
export type GrowthLengths = {visualLength:number;targetLength:number};

export type PhysicsProfile = {
  version: string;
  movement: {
    baseSpeed:number;
    candidateHighSpeed:number;
    speedDuringTravel?:(speed:number,elapsed:number,rubDistance:number|null,baseSpeed:number,maxSpeed:number)=>number;
  };
  boost: {
    distance:number;
    boundaryBoostable:boolean;
    cornerEligible:CornerEligibility;
    sourceAt:(head:Point,heading:Direction,arena:{width:number;height:number},obstacles:Obstacle[],distance:number,boundaryBoostable:boolean,cornerEligible:CornerEligibility)=>BoostSource|null;
  };
  growth: {
    lengthForScore:(score:number)=>number;
    thicknessForLength:(length:number)=>number;
    initialLength:(targetLength:number,boundaryDistance:number)=>number;
    lengthAfterTravel:(lengths:GrowthLengths,distance:number)=>number;
    tailTravelAfter:(lengths:GrowthLengths,distance:number)=>number;
  };
  camera: {
    nominalViewport:Viewport;
    scaleForLength:(length:number,viewport:Viewport)=>number;
    easeScale:(current:number,target:number,elapsedSeconds:number)=>number;
    focus:(head:Point,heading:Direction)=>Point;
  };
  collision: {
    firstCollision:(motion:Motion,arena:Viewport,obstacles:Obstacle[],goal:Rect|null,body:Point[],tailTravelAfter?:(distance:number)=>number)=>Hit|null;
  };
  food?: {
    intervalSeconds:number;
    pickupRadius:number;
    scorePerPickup:number;
    comboWindowSeconds:number;
    comboThreshold:number;
    advanceVelocity:(input:FoodVelocityInput)=>FoodVelocity;
  };
  rubbing?: {
    intervalSeconds:number;
    advance:(state:RubbingState,distance:number|null)=>void;
    speedWithFood:(rubbingSpeed:number,foodSpeed:number)=>number;
  };
  timing: {
    resolveTurn:(current:Direction,requested:Direction)=>Direction;
    retainSpeedOnTurn:(speed:number,previous:Direction,next:Direction)=>number;
    scheduleInput:(arrivalSeconds:number,config:RunConfig)=>number;
    predictTurnDistance:(distanceTravelled:number,speed:number,delaySeconds:number)=>number;
    minimumTurnInterval: number;
    minimumTurnDistance: number;
    rapidInputDelay: number;
  };
};

export { calibratedProfile, dalraeProfile as defaultProfile };

export function physicsProfileFor(id:PhysicsProfileId|undefined) {
  return id===calibratedProfileId ? calibratedProfile : dalraeProfile;
}
