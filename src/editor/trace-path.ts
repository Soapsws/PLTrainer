import {type Point,type RoomDefinition} from '../domain/model.ts';
import { obstacleContains } from '../domain/obstacles.ts';

export function pointInArena(point:Point, arena:{width:number;height:number}):Point {
  const insetX = Math.min(.0001,arena.width/2);
  const insetY = Math.min(.0001,arena.height/2);
  return {
    x:Math.max(insetX,Math.min(arena.width-insetX,point.x)),
    y:Math.max(insetY,Math.min(arena.height-insetY,point.y)),
  };
}

export function snapTracePoint(start:Point, pointer:Point):Point {
  return Math.abs(pointer.x-start.x) >= Math.abs(pointer.y-start.y)
    ? {x:pointer.x,y:start.y}
    : {x:start.x,y:pointer.y};
}

export function moveTraceCorner(points:Point[], index:number, target:Point):Point[] {
  const next = points.map(point=>({...point}));
  next[index] = {...target};
  for (const step of [-1,1]) {
    let shareX = true, shareY = true;
    for (let i=index+step; i>=0 && i<points.length && (shareX || shareY); i+=step) {
      shareX &&= points[i].x === points[i-step].x;
      shareY &&= points[i].y === points[i-step].y;
      if (shareX) next[i].x = target.x;
      if (shareY) next[i].y = target.y;
    }
  }
  // Keep all legs nonzero and facing in their original direction.
  for (let i=1;i<points.length;i++) {
    const axis = points[i].x === points[i-1].x ? 'y' : 'x';
    if ((next[i][axis]-next[i-1][axis])*(points[i][axis]-points[i-1][axis]) <= 0) return points;
  }
  return next;
}


export function moveTraceStart(points:Point[], target:Point, room:Pick<RoomDefinition,'arena'|'obstacles'>):Point[] {
  const start = pointInArena(target,room.arena);
  if (!points.length || room.obstacles.some(wall=>obstacleContains(wall,start))) return points;
  return moveTraceCorner(points,0,start);
}
