import type { Direction, Obstacle, Point, Rect, RunConfig } from '../domain/model.ts';
import { nearestOnSegment, segmentIntersectionFraction, segmentRectFraction } from './geometry.ts';
import { dalraeUnits, dalraeWorldCandidates, referenceLengthForScore, referenceRubIncrement, referenceSpeedAfterTick, referenceThickness, referenceZoom } from './reference.ts';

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
  dimensions: { lengthForScore:(score:number)=>number; thicknessForLength:(length:number)=>number; zoomForLength:(length:number,viewport:{width:number;height:number})=>number };
  collision: { firstCollision:(motion:Motion, arena:{width:number;height:number},obstacles:Obstacle[],goal:Rect|null,body:Point[],growthRemaining?:number)=>Hit|null };
  tick?: {
    intervalSeconds: number;
    advanceSpeed: (speed: number, rubDistance: number | null, combo: boolean) => number;
    foodComboWindowSeconds: number;
    foodComboThreshold: number;
  };
  timing: {
    scheduleInput: (arrivalSeconds:number,config:RunConfig)=>number;
    minimumTurnInterval: number;
    minimumTurnDistance: number;
    rapidInputDelay: number;
  };
};

function firstCollision(m:Motion,arena:{width:number;height:number},obstacles:Obstacle[],goal:Rect|null,body:Point[],growthRemaining=0):Hit|null {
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
  // Skip the head segment and its adjacent corner segment, as in Dalrae.
  // Old tail portions that have moved away by the contact time are excluded.
  const stepDistance=Math.hypot(dx,dy);
  let totalLength=0;
  for(let i=0;i<body.length-1;i++)totalLength+=Math.hypot(body[i+1].x-body[i].x,body[i+1].y-body[i].y);
  let pathDistance=0;
  for(let i=0;i<body.length-1;i++){
    const c=body[i],d=body[i+1],segmentLength=Math.hypot(d.x-c.x,d.y-c.y);
    if(i>1&&segmentLength>0){
      const t=segmentIntersectionFraction(a,b,c,d);
      if(t!==null){
        const contact={x:a.x+dx*t,y:a.y+dy*t};
        const along=Math.hypot(contact.x-c.x,contact.y-c.y);
        const tailTravel = Math.max(0, stepDistance * t - growthRemaining);
        if(pathDistance+along<=totalLength-tailTravel+1e-10) offer(t,'death','self');
      }
    }
    pathDistance+=segmentLength;
  }
  if(goal){const t=segmentRectFraction(a,b,goal);if(t!==null)offer(t,'completed','goal')}
  return hit;
}

// Room edges stand in for other snakes in solo practice. Apply Dalrae's
// nearest-point query to each eligible segment, endpoints included.
function sourceAt(head: Point, _heading: Direction, arena: {width:number;height:number}, obstacles: Obstacle[], distance: number, boundaryBoostable: boolean): BoostSource | null {
  let nearest: BoostSource | null = null;
  let best = distance;
  const consider = (kind: BoostSource['kind'], id: string, a: Point, b: Point) => {
    const point = nearestOnSegment(head, a, b);
    const separation = Math.hypot(head.x - point.x, head.y - point.y);
    if (separation < best) {
      nearest = {kind, id, point, distance: separation};
      best = separation;
    }
  };
  for (const o of obstacles) {
    if (!o.boostable) continue;
    const a = {x:o.x,y:o.y}, b = {x:o.x+o.width,y:o.y};
    const c = {x:b.x,y:o.y+o.height}, d = {x:a.x,y:c.y};
    consider('obstacle', o.id, a, b);
    consider('obstacle', o.id, b, c);
    consider('obstacle', o.id, c, d);
    consider('obstacle', o.id, d, a);
  }
  if (boundaryBoostable) {
    const a = {x:0,y:0}, b = {x:arena.width,y:0};
    const c = {x:b.x,y:arena.height}, d = {x:0,y:c.y};
    consider('boundary', 'top', a, b);
    consider('boundary', 'right', b, c);
    consider('boundary', 'bottom', c, d);
    consider('boundary', 'left', d, a);
  }
  return nearest;
}

export const defaultProfile: PhysicsProfile = {
  version:'dalrae-local-1',
  movement:{baseSpeed:dalraeWorldCandidates.baseSpeed,candidateHighSpeed:dalraeWorldCandidates.rubbingSpeedCeiling,resolveTurn:(current,request)=>current===request || (current==='left'&&request==='right') || (current==='right'&&request==='left') || (current==='up'&&request==='down') || (current==='down'&&request==='up') ? current : request,advanceSpeed:(speed,acceleration,dt,base,max)=>Math.max(base,Math.min(max,speed+acceleration*dt))},
  boost:{
    distance:dalraeWorldCandidates.rubbingRadius,
    maxAcceleration:0.18,
    curveExponent:1,
    decayRate:0.06,
    boundaryBoostable:false,
    cornerEligible:()=>true,
    sourceAt,
    accelerationAtDistance:(distance)=>referenceRubIncrement(distance)*0.06,
    decayWithoutSource:(speed,base,rate,dt)=>Math.max(base,speed-rate*dt),
    retainSpeedOnTurn:speed=>speed,
  },
  dimensions:{
    lengthForScore:referenceLengthForScore,
    thicknessForLength:referenceThickness,
    zoomForLength:referenceZoom,
  },
  collision:{firstCollision},
  tick:{
    intervalSeconds:dalraeUnits.updateSeconds,
    advanceSpeed:referenceSpeedAfterTick,
    foodComboWindowSeconds:dalraeUnits.foodComboWindowSeconds,
    foodComboThreshold:dalraeUnits.foodComboThreshold,
  },
  timing: {
    // This local run has no network to compensate for. Only add the latency selected by the player.
    scheduleInput: (arrival,config)=>arrival + config.latencyMs / 1000,
    minimumTurnInterval: 0.03,
    minimumTurnDistance: 2 / 50, // Two reference client coordinates per 50-coordinate grid interval.
    rapidInputDelay: 0.03,
  }
};
