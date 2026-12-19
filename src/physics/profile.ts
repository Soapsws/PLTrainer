import type { Direction, Obstacle, Point, Rect } from '../domain/model.ts';
import type { RubbingState } from './calibrated-rubbing.ts';

export type Motion = { from: Point; to: Point };
export type Hit = { fraction: number; kind: 'death' | 'completed'; detail: string; opponentId?:string };
export type BoostSource = { kind: 'obstacle' | 'boundary' | 'snake'; id: string; point: Point; distance: number };
export type SnakeSurface = {id:string; body:readonly Point[]};
export type CornerEligibility = (head:Point, start:Point, end:Point, heading:Direction)=>boolean;
export type Viewport = {width:number;height:number};
export type FoodVelocity = {speed:number;foodSpeed:number};
export type FoodVelocityInput = FoodVelocity & {rubbingSpeed:number;combo:boolean};
export type GrowthLengths = {visualLength:number;targetLength:number};

export type PhysicsProfile = {
  movement: {
    baseSpeed:number;
    candidateHighSpeed:number;
  };
  boost: {
    distance:number;
    boundaryBoostable:boolean;
    cornerEligible:CornerEligibility;
    sourceAt:(head:Point,heading:Direction,arena:{width:number;height:number},obstacles:Obstacle[],distance:number,boundaryBoostable:boolean,cornerEligible:CornerEligibility,opponents?:readonly SnakeSurface[])=>BoostSource|null;
  };
  growth: {
    lengthForScore:(score:number)=>number;
    thicknessForLength:(length:number)=>number;
    lengthAfterTravel:(lengths:GrowthLengths,distance:number)=>number;
    tailTravelAfter:(lengths:GrowthLengths,distance:number)=>number;
  };
  camera: {
    nominalViewport:Viewport;
    scaleForScore:(score:number,viewport:Viewport)=>number;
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
    scheduleInput:(arrivalSeconds:number,latencyMs:number)=>number;
    predictTurnDistance:(distanceTravelled:number,speed:number,delaySeconds:number)=>number;
    minimumTurnInterval: number;
    minimumTurnDistance: number;
    rapidInputDelay: number;
  };
};
