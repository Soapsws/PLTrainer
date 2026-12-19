import { contains, hotspotBounds, insideArena, maxHotspots, modeFor, roomGoal, vector, type Hotspot, type Obstacle, type Point, type RoomDefinition } from '../domain/model.ts';
import { segmentRectFraction } from '../physics/geometry.ts';
import { fitObstacle, obstacleContains } from '../domain/obstacles.ts';

export type WallCopy = Omit<Obstacle,'x'|'y'|'id'>;
export type HotspotCopy = Omit<Hotspot,'id'|'x'|'y'>;

export function hotspotAt(room:RoomDefinition, point:Point, worldPerPixel:number) {
  if (modeFor(room)!=='survival' || !room.hotspots) return null;
  const hotspots = [...room.hotspots].reverse();
  const handle = hotspots.find(spot=>Math.hypot(point.x-spot.x-spot.radius,point.y-spot.y-spot.radius)<=9*worldPerPixel);
  if (handle) return {spot:handle,resize:true};
  const spot = hotspots.find(spot=>contains(hotspotBounds(spot),point) ||
    Math.hypot(point.x-spot.x,point.y-spot.y)<=8*worldPerPixel);
  return spot ? {spot,resize:false} : null;
}

export function isEmptyPastePoint(room:RoomDefinition, point:Point, worldPerPixel:number) {
  if (!insideArena(point,room.arena) || room.obstacles.some(wall=>obstacleContains(wall,point,true))) return false;
  if (room.food?.some(food=>Math.hypot(food.x-point.x,food.y-point.y)<=Math.max(.135,5*worldPerPixel))) return false;

  if (room.bots?.some(bot=>Math.hypot(bot.x-point.x,bot.y-point.y)<=Math.max(.14,12*worldPerPixel))) return false;

  const mode = modeFor(room);
  if (mode==='navigation' && room.goal && contains(room.goal,point)) return false;
  if (mode==='survival' && hotspotAt(room,point,worldPerPixel)) return false;
  const trace = mode==='tracer' ? room.trace : undefined;
  const tolerance = (trace?.length ? 7 : 12)*worldPerPixel;
  const hitBox = {x:point.x-tolerance,y:point.y-tolerance,width:2*tolerance,height:2*tolerance};
  if (mode==='tracer' && trace?.length) {
    const endpoint = roomGoal(room);
    return !(endpoint && contains(endpoint,point)) && !trace.some((vertex,index)=>
      contains(hitBox,vertex) || (index>0 && segmentRectFraction(trace[index-1],vertex,hitBox)!==null));
  }
  const heading = vector[room.spawn.direction];
  const tip = {x:room.spawn.x+.9*heading.x,y:room.spawn.y+.9*heading.y};
  return Math.hypot(room.spawn.x-point.x,room.spawn.y-point.y)>Math.max(.22,tolerance) &&
    segmentRectFraction(room.spawn,tip,hitBox)===null;
}

export function wallPasteAt(room:RoomDefinition, wall:WallCopy, point:Point) {
  const {width,height} = wall;
  if (!insideArena(point,room.arena) || !Number.isFinite(width) || !Number.isFinite(height) || width<=0 || height<=0 ||
      room.obstacles.length>=500) return null;
  const placement = fitObstacle({...wall,x:point.x-width/2,y:point.y-height/2},room.arena);
  if (!placement) return null;
  const traceStart = modeFor(room)==='tracer' ? room.trace?.[0] : undefined;
  if (obstacleContains(placement,room.spawn) || (traceStart && obstacleContains(placement,traceStart)) ||
      room.food?.some(food=>obstacleContains(placement,food)) ||
      room.bots?.some(bot=>obstacleContains(placement,bot))) return null;
  return placement;
}

export function hotspotPasteAt(room:RoomDefinition, hotspot:HotspotCopy, point:Point) {
  if (modeFor(room)!=='survival' || !insideArena(point,room.arena) || (room.hotspots?.length ?? 0)>=maxHotspots) return null;
  return {...hotspot,x:point.x,y:point.y};
}
