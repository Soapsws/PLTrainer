import type { Direction, Obstacle, Point, Rect, RunConfig } from '../domain/model.ts';
import { segmentIntersectionFraction, segmentRectFraction } from './geometry.ts';
import { provisionalGeometry } from './measurements.ts';
import { dalraeWorldCandidates, referenceRateNormalizedToBase, referenceThicknessRatio, referenceZoomRatio } from './reference.ts';

export type Motion = { from: Point; to: Point };
export type Hit = { fraction: number; kind: 'death' | 'completed'; detail: string };
export type BoostSource = { kind: 'obstacle' | 'boundary'; id: string; point: Point; distance: number };
export type CornerEligibility = (head:Point, start:Point, end:Point, heading:Direction)=>boolean;
export type PhysicsProfile = {
  version: string;
  movement: { baseSpeed: number; candidateHighSpeed: number; resolveTurn: (current:Direction, requested:Direction)=>Direction; advanceSpeed:(speed:number,acceleration:number,dt:number,baseSpeed:number,maxSpeed:number)=>number };
  boost: {
    distance: number; maxAcceleration: number; curveExponent: number; decayRate: number; boundaryBoostable: boolean;
    cornerEligible:CornerEligibility;
    sourceAt:(head:Point,heading:Direction,arena:{width:number;height:number},obstacles:Obstacle[],distance:number,boundaryBoostable:boolean,cornerEligible:CornerEligibility)=>BoostSource|null;
    accelerationAtDistance:(distance:number,radius:number,maxAcceleration:number,exponent:number)=>number;
    decayWithoutSource:(speed:number,baseSpeed:number,decayRate:number,dt:number)=>number;
    retainSpeedOnTurn:(speed:number,previous:Direction,next:Direction)=>number;
  };
  dimensions: { initialLength:(config:RunConfig)=>number; thicknessForLength:(length:number)=>number; zoomForLength:(length:number,viewport:{width:number;height:number})=>number; lengthAfterPickup:(length:number,pickupWorldUnits:number)=>number };
  collision: { firstCollision:(motion:Motion, arena:{width:number;height:number},obstacles:Obstacle[],goal:Rect|null,body:Point[])=>Hit|null };
  timing: { scheduleInput:(arrivalSeconds:number,config:RunConfig)=>number };
};

function firstCollision(m:Motion,arena:{width:number;height:number},obstacles:Obstacle[],goal:Rect|null,body:Point[]):Hit|null {
  let hit:Hit|null=null;
  const offer=(fraction:number,kind:Hit['kind'],detail:string)=>{
    if(fraction>=0&&fraction<=1&&(!hit||fraction<hit.fraction-1e-12||Math.abs(fraction-hit.fraction)<=1e-12&&kind==='death')) hit={fraction,kind,detail};
  };
  const {from:a,to:b}=m,dx=b.x-a.x,dy=b.y-a.y;
  if(b.x<=0&&b.x<a.x) offer(-a.x/dx,'death','arena');
  if(b.x>=arena.width&&b.x>a.x) offer((arena.width-a.x)/dx,'death','arena');
  if(b.y<=0&&b.y<a.y) offer(-a.y/dy,'death','arena');
  if(b.y>=arena.height&&b.y>a.y) offer((arena.height-a.y)/dy,'death','arena');
  for(const o of obstacles){const t=segmentRectFraction(a,b,o);if(t!==null)offer(t,'death',o.id)}
  // The adjacent head segment is part of the moving player, not an obstacle.
  // Old tail portions that have moved away by the contact time are excluded.
  const stepDistance=Math.hypot(dx,dy);
  let totalLength=0;
  for(let i=0;i<body.length-1;i++)totalLength+=Math.hypot(body[i+1].x-body[i].x,body[i+1].y-body[i].y);
  let pathDistance=0;
  for(let i=0;i<body.length-1;i++){
    const c=body[i],d=body[i+1],segmentLength=Math.hypot(d.x-c.x,d.y-c.y);
    if(i>0&&segmentLength>0){
      const t=segmentIntersectionFraction(a,b,c,d);
      if(t!==null&&t>1e-10){
        const contact={x:a.x+dx*t,y:a.y+dy*t};
        const along=Math.hypot(contact.x-c.x,contact.y-c.y);
        if(pathDistance+along<=totalLength-stepDistance*t+1e-10) offer(t,'death','self');
      }
    }
    pathDistance+=segmentLength;
  }
  if(goal){const t=segmentRectFraction(a,b,goal);if(t!==null)offer(t,'completed','goal')}
  return hit;
}

function sourceAt(head:Point,heading:Direction,arena:{width:number;height:number},obstacles:Obstacle[],distance:number,boundaryBoostable:boolean,cornerEligible:CornerEligibility):BoostSource|null {
  const horizontal=heading==='left'||heading==='right';
  let nearest:BoostSource|null=null,best=distance;
  const consider=(kind:BoostSource['kind'],id:string,a:Point,b:Point)=>{
    const projected=horizontal?head.x:head.y;
    const start=horizontal?a.x:a.y,end=horizontal?b.x:b.y;
    // Default behavior rejects diagonal proximity beyond a segment endpoint.
    if((projected<Math.min(start,end)||projected>Math.max(start,end))&&!cornerEligible(head,a,b,heading))return;
    const point=horizontal?{x:Math.max(Math.min(projected,Math.max(start,end)),Math.min(start,end)),y:a.y}:{x:a.x,y:Math.max(Math.min(projected,Math.max(start,end)),Math.min(start,end))};
    const d=horizontal?Math.abs(head.y-point.y):Math.abs(head.x-point.x);
    if(d<best){best=d;nearest={kind,id,point,distance:d}}
  };
  for(const o of obstacles){
    if(!o.boostable)continue;
    if(horizontal){consider('obstacle',o.id,{x:o.x,y:o.y},{x:o.x+o.width,y:o.y});consider('obstacle',o.id,{x:o.x,y:o.y+o.height},{x:o.x+o.width,y:o.y+o.height})}
    else{consider('obstacle',o.id,{x:o.x,y:o.y},{x:o.x,y:o.y+o.height});consider('obstacle',o.id,{x:o.x+o.width,y:o.y},{x:o.x+o.width,y:o.y+o.height})}
  }
  if(boundaryBoostable){
    if(horizontal){consider('boundary','top',{x:0,y:0},{x:arena.width,y:0});consider('boundary','bottom',{x:0,y:arena.height},{x:arena.width,y:arena.height})}
    else{consider('boundary','left',{x:0,y:0},{x:0,y:arena.height});consider('boundary','right',{x:arena.width,y:0},{x:arena.width,y:arena.height})}
  }
  return nearest;
}

export const defaultProfile: PhysicsProfile = {
  version:'shell-5',
  movement:{baseSpeed:provisionalGeometry.baseSpeed,candidateHighSpeed:provisionalGeometry.playableHighSpeedCeiling,resolveTurn:(current,request)=>current===request || (current==='left'&&request==='right') || (current==='right'&&request==='left') || (current==='up'&&request==='down') || (current==='down'&&request==='up') ? current : request,advanceSpeed:(speed,acceleration,dt,base,max)=>Math.max(base,Math.min(max,speed+acceleration*dt))},
  boost:{distance:provisionalGeometry.observedBoostInteractionRadius,maxAcceleration:referenceRateNormalizedToBase(provisionalGeometry.baseSpeed).maximumRubAcceleration,curveExponent:1,decayRate:referenceRateNormalizedToBase(provisionalGeometry.baseSpeed).decay,boundaryBoostable:true,
    cornerEligible:()=>false,sourceAt,
    // Unverified falloff hypothesis; keep independent of decay, turn retention, and edge eligibility.
    accelerationAtDistance:(d,radius,max,exponent)=>max*Math.pow(Math.max(0,1-d/radius),exponent),
    decayWithoutSource:(speed,base,rate,dt)=>Math.max(base,speed-rate*dt),
    retainSpeedOnTurn:speed=>speed},
  dimensions:{initialLength:c=>c.startingLength,
    thicknessForLength:length=>provisionalGeometry.minimumVisualThickness*referenceThicknessRatio(length,provisionalGeometry.minimumPlayerLength),
    zoomForLength:(length,viewport)=>viewport.height/provisionalGeometry.minimumVerticalCameraScope*referenceZoomRatio(length,provisionalGeometry.minimumPlayerLength),
    lengthAfterPickup:(length,pickupWorldUnits=dalraeWorldCandidates.foodLengthIncrement)=>length+pickupWorldUnits},
  collision:{firstCollision},
  timing:{scheduleInput:arrival=>arrival}
};
