import type { Direction, Obstacle, Point, Rect } from '../domain/model.ts';
import type { BoostSource, CornerEligibility, Hit, Motion } from './profile.ts';

/** First inclusive intersection of a point's swept segment with a solid rectangle. */
export function segmentRectFraction(a: Point, b: Point, r: Rect): number | null {
  let lo = 0, hi = 1;
  const dx = b.x - a.x, dy = b.y - a.y;
  for (const [p, q] of [[-dx, a.x-r.x], [dx, r.x+r.width-a.x], [-dy, a.y-r.y], [dy, r.y+r.height-a.y]]) {
    if (p === 0) { if (q < 0) return null; }
    else { const t = q / p; if (p < 0) lo = Math.max(lo, t); else hi = Math.min(hi, t); if (lo > hi) return null; }
  }
  return lo;
}

export function nearestOnSegment(point: Point, a: Point, b: Point): Point {
  const dx=b.x-a.x,dy=b.y-a.y,denom=dx*dx+dy*dy;
  const t=denom===0?0:Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.y-a.y)*dy)/denom));
  return {x:a.x+dx*t,y:a.y+dy*t};
}

/** Swept head versus an axis-aligned body segment. Parallel overlap is handled. */
export function segmentIntersectionFraction(a: Point,b: Point,c: Point,d: Point): number | null {
  const x=Math.min(c.x,d.x), right=Math.max(c.x,d.x);
  const y=Math.min(c.y,d.y), bottom=Math.max(c.y,d.y);
  if (Math.max(a.x,b.x)<x || Math.min(a.x,b.x)>right ||
      Math.max(a.y,b.y)<y || Math.min(a.y,b.y)>bottom) return null;
  return segmentRectFraction(a,b,{x,y,width:right-x,height:bottom-y});
}

export function firstCollision(m:Motion,arena:{width:number;height:number},obstacles:Obstacle[],goal:Rect|null,body:Point[],tailTravelAfter:(distance:number)=>number = distance=>distance):Hit|null {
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
  // Ignore the common endpoint when the head leaves the attached segment.
  // Old tail portions that have moved away by the contact time are excluded.
  const stepDistance=Math.hypot(dx,dy);
  let totalLength=0;
  for(let i=0;i<body.length-1;i++)totalLength+=Math.hypot(body[i+1].x-body[i].x,body[i+1].y-body[i].y);
  let pathDistance=0;
  for(let i=0;i<body.length-1;i++){
    const c=body[i],d=body[i+1],segmentLength=Math.hypot(d.x-c.x,d.y-c.y);
    if(stepDistance>0&&segmentLength>0){
      const t=segmentIntersectionFraction(a,b,c,d);
      const leavingAttachedSegment = pathDistance===0 && t===0 && dx*(d.x-c.x)+dy*(d.y-c.y)<=0;
      if(t!==null&&!leavingAttachedSegment){
        const contact={x:a.x+dx*t,y:a.y+dy*t};
        const along=Math.hypot(contact.x-c.x,contact.y-c.y);
        const tailTravel = tailTravelAfter(stepDistance * t);
        if(pathDistance+along<=totalLength-tailTravel+1e-10) offer(t,'death','self');
      }
    }
    pathDistance+=segmentLength;
  }
  if(goal){const t=segmentRectFraction(a,b,goal);if(t!==null)offer(t,'completed','goal')}
  return hit;
}

// Room edges stand in for other snakes in solo practice. The profile
// chooses which segments to pass to this nearest-point query.
export function sourceAt(head: Point, heading: Direction, arena: {width:number;height:number}, obstacles: Obstacle[], distance: number, boundaryBoostable: boolean, eligible:CornerEligibility): BoostSource | null {
  let nearest: BoostSource | null = null;
  let best = distance;
  const consider = (kind: BoostSource['kind'], id: string, a: Point, b: Point) => {
    if (!eligible(head,a,b,heading)) return;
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
