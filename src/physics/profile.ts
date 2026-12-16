import type { Direction, Obstacle, Point, Rect, RunConfig } from '../domain/model.ts';
import { provisionalGeometry } from './measurements.ts';
export type Motion = { from: Point; to: Point };
export type Hit = { fraction: number; kind: 'death' | 'completed'; detail: string };
export type PhysicsProfile = {
  version: string;
  movement: { baseSpeed: number; candidateHighSpeed: number; resolveTurn: (current:Direction, requested:Direction)=>Direction; advanceSpeed:(speed:number,eligible:boolean,dt:number)=>number };
  boost: { distance: number; eligible:(head:Point,heading:Direction,obstacles:Obstacle[],distance:number)=>boolean };
  dimensions: { initialLength:(config:RunConfig)=>number; thicknessForLength:(length:number)=>number; zoomForLength:(length:number,viewport:{width:number;height:number})=>number };
  collision: { clearance:number; firstCollision:(motion:Motion, arena:{width:number;height:number},obstacles:Obstacle[],goal:Rect|null,body:Point[],clearance:number)=>Hit|null };
  timing: { scheduleInput:(arrivalSeconds:number,config:RunConfig)=>number };
};
function segmentRect(a:Point,b:Point,r:Rect): number | null {
  let lo=0, hi=1; const dx=b.x-a.x,dy=b.y-a.y;
  for (const [p,q] of [[-dx,a.x-r.x],[dx,r.x+r.width-a.x],[-dy,a.y-r.y],[dy,r.y+r.height-a.y]]) {
    if (p===0) { if(q<0) return null; } else { const t=q/p; if(p<0) lo=Math.max(lo,t); else hi=Math.min(hi,t); if(lo>hi) return null; }
  } return lo;
}
function firstCollision(m:Motion,arena:{width:number;height:number},obstacles:Obstacle[],goal:Rect|null,_body:Point[],clearance:number):Hit|null {
  let hit:Hit|null=null; const offer=(fraction:number,kind:Hit['kind'],detail:string)=> { if(fraction>=0 && fraction<=1 && (!hit || fraction<hit.fraction || fraction===hit.fraction && kind==='death')) hit={fraction,kind,detail}; };
  const {from:a,to:b}=m; const c=clearance;
  if(b.x<=c && b.x<a.x) offer((c-a.x)/(b.x-a.x),'death','arena');
  if(b.x>=arena.width-c && b.x>a.x) offer((arena.width-c-a.x)/(b.x-a.x),'death','arena');
  if(b.y<=c && b.y<a.y) offer((c-a.y)/(b.y-a.y),'death','arena');
  if(b.y>=arena.height-c && b.y>a.y) offer((arena.height-c-a.y)/(b.y-a.y),'death','arena');
  for(const o of obstacles) { const t=segmentRect(a,b,{x:o.x-c,y:o.y-c,width:o.width+2*c,height:o.height+2*c}); if(t!==null) offer(t,'death',o.id); }
  if(goal) { const t=segmentRect(a,b,goal); if(t!==null) offer(t,'completed','goal'); }
  return hit;
}
export const defaultProfile: PhysicsProfile = {
  version:'shell-2',
  movement:{baseSpeed:3.61,candidateHighSpeed:9.7,resolveTurn:(current,request)=>current===request || (current==='left'&&request==='right') || (current==='right'&&request==='left') || (current==='up'&&request==='down') || (current==='down'&&request==='up') ? current : request,advanceSpeed:(speed,eligible,dt)=>eligible?Math.min(9.7,speed+3*dt):Math.max(3.61,speed-3*dt)},
  boost:{distance:provisionalGeometry.observedBoostInteractionRadius,eligible:(p,d,os,dist)=>os.some(o=>{
    if (!o.boostable) return false;
    if (d==='left'||d==='right') {
      const x=Math.max(o.x,Math.min(p.x,o.x+o.width));
      return Math.hypot(p.x-x,p.y-o.y)<=dist || Math.hypot(p.x-x,p.y-(o.y+o.height))<=dist;
    }
    const y=Math.max(o.y,Math.min(p.y,o.y+o.height));
    return Math.hypot(p.x-o.x,p.y-y)<=dist || Math.hypot(p.x-(o.x+o.width),p.y-y)<=dist;
  })},
  dimensions:{initialLength:c=>c.startingLength,thicknessForLength:(_length)=>provisionalGeometry.minimumVisualThickness,zoomForLength:(_length,viewport)=>viewport.height/provisionalGeometry.minimumVerticalCameraScope},
  collision:{clearance:0.08,firstCollision},
  timing:{scheduleInput:arrival=>arrival}
};
