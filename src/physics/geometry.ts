import type { Point, Rect } from '../domain/model.ts';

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
