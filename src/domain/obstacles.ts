import type { Obstacle, Point, Rect } from './model.ts';

export type RotatedRect = Rect & { rotation?:number };
type ArenaSize = Pick<Rect,'width'|'height'>;

export const obstacleEpsilon = 1e-12;

export function cardinalRotation(degrees:number) {
  return ((Math.round((degrees%360)/90)*90)%360+360)%360;
}

export function rectCenter(rect:Rect):Point {
  return {x:rect.x+rect.width/2,y:rect.y+rect.height/2};
}

export function rotateOffset(point:Point, degrees:number):Point {
  if (!degrees) return point;
  const angle = (degrees%360)*Math.PI/180;
  const roundAxis = (n:number) => Math.abs(n)<obstacleEpsilon ? 0 : n;
  const cos = roundAxis(Math.cos(angle)), sin = roundAxis(Math.sin(angle));
  return {x:point.x*cos-point.y*sin,y:point.x*sin+point.y*cos};
}

export function rotateAround(center:Point, point:Point, degrees:number):Point {
  if (!degrees) return point;
  const rotated = rotateOffset({x:point.x-center.x,y:point.y-center.y},degrees);
  return {x:center.x+rotated.x,y:center.y+rotated.y};
}

export function obstacleLocal(rect:RotatedRect, point:Point):Point {
  return rect.rotation ? rotateAround(rectCenter(rect),point,-rect.rotation) : point;
}

export function obstacleCorners(rect:RotatedRect) {
  const {x,y,width,height,rotation=0} = rect;
  const corners = [{x,y},{x:x+width,y},{x:x+width,y:y+height},{x,y:y+height}];
  if (!rotation) return corners;
  const center = rectCenter(rect);
  return corners.map(point=>rotateAround(center,point,rotation));
}

export function snakeSegmentLine(rect:RotatedRect):[Point,Point] {
  const center = rectCenter(rect);
  const offset = rotateOffset({x:rect.width/2,y:0},rect.rotation ?? 0);
  return [{x:center.x-offset.x,y:center.y-offset.y},{x:center.x+offset.x,y:center.y+offset.y}];
}

export function obstacleBounds(rect:RotatedRect):Rect {
  if (!rect.rotation) return rect;
  const points = obstacleCorners(rect);
  const x = Math.min(...points.map(p=>p.x)), y = Math.min(...points.map(p=>p.y));
  return {x,y,width:Math.max(...points.map(p=>p.x))-x,height:Math.max(...points.map(p=>p.y))-y};
}

export function fitObstacle<T extends RotatedRect>(rect:T, arena:ArenaSize):T|null {
  const bounds = obstacleBounds(rect);
  if (bounds.width>arena.width+obstacleEpsilon || bounds.height>arena.height+obstacleEpsilon) return null;
  const shiftX = Math.max(0,-bounds.x)-Math.max(0,bounds.x+bounds.width-arena.width);
  const shiftY = Math.max(0,-bounds.y)-Math.max(0,bounds.y+bounds.height-arena.height);
  return {...rect,x:rect.x+shiftX,y:rect.y+shiftY};
}

export function obstacleContains(rect:RotatedRect & Pick<Obstacle,'kind'>, point:Point, visual = false) {
  const local = obstacleLocal(rect,point);
  if (local.x<rect.x-obstacleEpsilon || local.x>rect.x+rect.width+obstacleEpsilon) return false;
  if (rect.kind==='snake-segment' && !visual) {
    return Math.abs(local.y-rectCenter(rect).y)<=obstacleEpsilon;
  }
  return local.y>=rect.y-obstacleEpsilon && local.y<=rect.y+rect.height+obstacleEpsilon;
}
