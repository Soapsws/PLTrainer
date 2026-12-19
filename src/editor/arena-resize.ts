import { cloneRoom, type Point, type RoomDefinition } from '../domain/model.ts';
import { obstacleBounds } from '../domain/obstacles.ts';
import type { WallEdge } from '../rendering/wall-handles.ts';

export function resizeArena(original:RoomDefinition,edge:WallEdge,delta:Point):RoomDefinition {
  const horizontal = edge==='left' || edge==='right';
  const leading = edge==='left' || edge==='top';
  const axis = horizontal ? 'x' : 'y';
  const dimension = horizontal ? 'width' : 'height';
  const size = original.arena[dimension];
  const minimumSize = Math.min(.1,size);
  let low = size, high = 0;

  const include = (start:number,end=start,strict=false) => {
    // Interior-only points retain a little clearance when the boundary reaches them.
    const margin = strict ? .001 : 0;
    low = Math.min(low,Math.max(0,start-margin));
    high = Math.max(high,Math.min(size,end+margin));
  };
  const includePoint = (point:Point) => include(point[axis],point[axis],true);
  for (const obstacle of original.obstacles) {
    const box = obstacleBounds(obstacle);
    include(box[axis],box[axis]+box[dimension]);
  }
  if (original.goal) include(original.goal[axis],original.goal[axis]+original.goal[dimension]);
  for (const bot of original.bots ?? []) {
    includePoint(bot);
    if (bot.patrol) include(bot.patrol[axis],bot.patrol[axis]+bot.patrol[dimension]);
  }
  includePoint(original.spawn);
  for (const points of [original.trace,original.food,original.hotspots]) {
    for (const point of points ?? []) includePoint(point);
  }

  const motion = leading
    ? Math.max(size-1000,Math.min(low,size-minimumSize,delta[axis]))
    : Math.min(1000-size,Math.max(high-size,minimumSize-size,delta[axis]));
  if (motion===0) return original;
  const room = cloneRoom(original);
  room.arena[dimension] = size+(leading ? -motion : motion);
  if (leading) {
    const shift = (point:Point) => {point[axis] -= motion};
    shift(room.spawn);
    if (room.goal) shift(room.goal);
    for (const points of [room.obstacles,room.trace,room.food,room.hotspots]) {
      for (const point of points ?? []) shift(point);
    }
    for (const bot of room.bots ?? []) {
      shift(bot);
      if (bot.patrol) shift(bot.patrol);
    }
  }
  return room;
}
