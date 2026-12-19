import type { Obstacle, Point, Rect } from '../domain/model.ts';
import { obstacleEpsilon, snakeSegmentLine } from '../domain/obstacles.ts';
import { obstacleColor } from './colors.ts';

function matchingCorner(a:Obstacle,b:Obstacle) {
  const angleA = a.rotation ?? 0, angleB = b.rotation ?? 0;
  return a.kind==='snake-segment' && b.kind==='snake-segment' &&
    angleA%90===0 && angleB%90===0 && Math.abs(angleA-angleB)%180===90 &&
    a.boostable===b.boostable && Math.abs(a.height-b.height)<=obstacleEpsilon &&
    obstacleColor(a,'color').toLowerCase()===obstacleColor(b,'color').toLowerCase();
}

const cornerCache = new WeakMap<readonly Obstacle[],ReadonlyMap<string,Rect[]>>();

export function snakeCornerJoins(obstacles:readonly Obstacle[]):ReadonlyMap<string,Rect[]> {
  const cached = cornerCache.get(obstacles);
  if (cached) return cached;
  const joins = new Map<string,Rect[]>();
  const endpoints = obstacles.flatMap((obstacle,index)=>obstacle.kind==='snake-segment'
    ? snakeSegmentLine(obstacle).map(point=>({point,obstacle,index})) : [])
    .sort((a,b)=>a.point.x-b.point.x);
  for (const [i,a] of endpoints.entries()) {
    for (let j=i+1;j<endpoints.length;j++) {
      const b = endpoints[j];
      if (b.point.x-a.point.x>obstacleEpsilon) break;
      if (Math.abs(a.point.y-b.point.y)>obstacleEpsilon || !matchingCorner(a.obstacle,b.obstacle)) continue;
      const {id,height} = a.index>b.index ? a.obstacle : b.obstacle;
      const tiles = joins.get(id) ?? [];
      const half = height/2;
      // The square overlaps both butt caps and fills the missing outside quarter of the elbow.
      tiles.push({x:a.point.x-half,y:a.point.y-half,width:height,height});
      joins.set(id,tiles);
    }
  }
  cornerCache.set(obstacles,joins);
  return joins;
}

export function snapSnakeCorner(segment:Obstacle,obstacles:readonly Obstacle[],range:number):Obstacle {
  if (segment.kind!=='snake-segment') return segment;
  let nearest = range;
  let shift:Point|undefined;
  const endpoints = snakeSegmentLine(segment);
  for (const other of obstacles) {
    if (other.id===segment.id || !matchingCorner(segment,other)) continue;
    for (const a of endpoints) for (const b of snakeSegmentLine(other)) {
      const offset = {x:b.x-a.x,y:b.y-a.y};
      const distance = Math.hypot(offset.x,offset.y);
      if (distance>=nearest) continue;
      nearest = distance;
      shift = offset;
    }
  }
  return shift ? {...segment,x:segment.x+shift.x,y:segment.y+shift.y} : segment;
}
