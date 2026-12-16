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
  const dx=b.x-a.x,dy=b.y-a.y,ex=d.x-c.x,ey=d.y-c.y;
  const cross=dx*ey-dy*ex;
  if (Math.abs(cross)>1e-12) {
    const qx=c.x-a.x,qy=c.y-a.y;
    const t=(qx*ey-qy*ex)/cross,u=(qx*dy-qy*dx)/cross;
    return t>=0&&t<=1&&u>=0&&u<=1?t:null;
  }
  if (Math.abs((c.x-a.x)*dy-(c.y-a.y)*dx)>1e-12) return null;
  const length2=dx*dx+dy*dy;
  if(length2===0) return null;
  const tc=((c.x-a.x)*dx+(c.y-a.y)*dy)/length2;
  const td=((d.x-a.x)*dx+(d.y-a.y)*dy)/length2;
  const enter=Math.max(0,Math.min(tc,td)),exit=Math.min(1,Math.max(tc,td));
  return enter<=exit?enter:null;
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
