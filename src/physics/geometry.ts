import type { Direction, Obstacle, Point, Rect } from '../domain/model.ts';
import { obstacleCorners, obstacleEpsilon, obstacleLocal, rectCenter, snakeSegmentLine } from '../domain/obstacles.ts';
import type { BoostSource, CornerEligibility, Hit, Motion, SnakeSurface } from './profile.ts';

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
  for (const obstacle of obstacles) {
    let from = obstacleLocal(obstacle,a), to = obstacleLocal(obstacle,b);
    let bounds:Rect = obstacle;
    if (obstacle.kind==='snake-segment') {
      const y = rectCenter(obstacle).y;
      // Keep a collinear sweep collinear after the inverse rotation.
      if (Math.abs(from.y-y)<=obstacleEpsilon) from = {...from,y};
      if (Math.abs(to.y-y)<=obstacleEpsilon) to = {...to,y};
      bounds = {...obstacle,y,height:0};
    }
    const fraction = segmentRectFraction(from,to,bounds);
    if (fraction!==null) offer(fraction,'death',obstacle.id);
  }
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

export function firstSnakeContact(motion:Motion,opponent:Motion,body:readonly Point[],length:number,
  tailTravelAfter:(fraction:number)=>number):Hit|null {
  const dx = motion.to.x-motion.from.x, dy = motion.to.y-motion.from.y;
  const ox = opponent.to.x-opponent.from.x, oy = opponent.to.y-opponent.from.y;
  const gapX = opponent.from.x-motion.from.x, gapY = opponent.from.y-motion.from.y;
  const relativeX = dx-ox, relativeY = dy-oy;
  const epsilon = 1e-10;
  let first = Infinity;
  // Solve for a simultaneous meeting of the two heads, including collinear motion.
  const relative = Math.abs(relativeX)>=Math.abs(relativeY) ? relativeX : relativeY;
  const gap = Math.abs(relativeX)>=Math.abs(relativeY) ? gapX : gapY;
  const meeting = Math.abs(relative)>epsilon ? gap/relative : 0;
  if (meeting>=0 && meeting<=1 && Math.abs(relativeX*meeting-gapX)<=epsilon &&
      Math.abs(relativeY*meeting-gapY)<=epsilon) first = meeting;

  const newTrail = segmentIntersectionFraction(motion.from,motion.to,opponent.from,opponent.to);
  if (newTrail!==null && (gapX-dx*newTrail)**2+(gapY-dy*newTrail)**2 <=
      (Math.hypot(ox,oy)*newTrail+epsilon)**2) first = Math.min(first,newTrail);

  let pathDistance = 0;
  for (let i=1;i<body.length;i++) {
    const a = body[i-1], b = body[i];
    const segmentLength = Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
    if (!segmentLength) continue;
    const entry = segmentIntersectionFraction(motion.from,motion.to,a,b);
    if (entry!==null && entry<first) {
      const remaining = (fraction:number) => length-tailTravelAfter(fraction)-pathDistance-
        Math.abs(motion.from.x+dx*fraction-a.x)-Math.abs(motion.from.y+dy*fraction-a.y);
      if (remaining(entry)>=-epsilon) first = entry;
      else if (a.x===b.x ? dx===0 : dy===0) {
        // A head moving along the same line can catch the tail after entering the vacated portion.
        const reverseEntry = segmentIntersectionFraction(motion.to,motion.from,a,b);
        if (reverseEntry!==null) {
          let lo = entry, hi = 1-reverseEntry;
          if (hi>lo && remaining(hi)>=-epsilon) {
            for (let i=0;i<32;i++) {
              const mid = (lo+hi)/2;
              if (remaining(mid)>=-epsilon) hi = mid;
              else lo = mid;
            }
            first = Math.min(first,hi);
          }
        }
      }
    }
    pathDistance += segmentLength;
  }
  return Number.isFinite(first) ? {fraction:first,kind:'death',detail:'opponent'} : null;
}

// Room edges can stand in for other snakes in solo practice. The profile
// chooses which segments to pass to this nearest-point query.
export function sourceAt(head: Point, heading: Direction, arena: {width:number;height:number}, obstacles: Obstacle[], distance: number, boundaryBoostable: boolean, eligible:CornerEligibility, opponents:readonly SnakeSurface[] = []): BoostSource | null {
  let nearest: BoostSource | null = null;
  let best = distance;
  const consider = (kind: BoostSource['kind'], id: string, a: Point, b: Point) => {
    if (!eligible(head,a,b,heading)) return;
    const horizontal = heading==='left' || heading==='right';
    const fraction = horizontal ? (head.x-a.x)/(b.x-a.x) : (head.y-a.y)/(b.y-a.y);
    if (!(fraction>=0 && fraction<=1)) return;
    const point = horizontal
      ? {x:head.x,y:a.y+(b.y-a.y)*fraction}
      : {x:a.x+(b.x-a.x)*fraction,y:head.y};
    const separation = Math.hypot(head.x - point.x, head.y - point.y);
    if (separation < best) {
      nearest = {kind, id, point, distance: separation};
      best = separation;
    }
  };
  for (const o of obstacles) {
    if (!o.boostable) continue;
    if (o.kind==='snake-segment') {
      const [a,b] = snakeSegmentLine(o);
      consider('obstacle',o.id,a,b);
      continue;
    }
    const [a,b,c,d] = obstacleCorners(o);
    consider('obstacle', o.id, a, b);
    consider('obstacle', o.id, b, c);
    consider('obstacle', o.id, c, d);
    consider('obstacle', o.id, d, a);
  }
  for (const {body,id} of opponents) for (let i=1;i<body.length;i++) consider('snake',id,body[i-1],body[i]);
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
