import { contains, type Obstacle, type Point, type Rect } from '../domain/model.ts';
import { fitObstacle, rectCenter, rotateAround, rotateOffset, type RotatedRect } from '../domain/obstacles.ts';

export type WallEdge = 'left' | 'right' | 'top' | 'bottom';
type EditableRect = RotatedRect & Pick<Obstacle,'kind'>;

export function wallHandles(wall: EditableRect, worldPerPixel: number): {edge: WallEdge; center: Point}[] {
  const offset = 13 * worldPerPixel;
  const midX = wall.x + wall.width / 2;
  const midY = wall.y + wall.height / 2;
  const handles:{edge:WallEdge;center:Point}[] = [
    {edge: 'left', center: {x: wall.x - offset, y: midY}},
    {edge: 'right', center: {x: wall.x + wall.width + offset, y: midY}},
    {edge: 'top', center: {x: midX, y: wall.y - offset}},
    {edge: 'bottom', center: {x: midX, y: wall.y + wall.height + offset}},
  ];
  return handles.filter(({edge})=>wall.kind!=='snake-segment' || edge==='left' || edge==='right')
    .map(({edge,center})=>({edge,center:rotateAround({x:midX,y:midY},center,wall.rotation ?? 0)}));
}

export type RotationWidget = {pivot:Point; handle:Point; active?:boolean; blocked?:boolean};

export function rotationWidget(bounds:Rect, viewport:Rect, pixel:number):RotationWidget {
  const pivot = rectCenter(bounds);
  const offset = 37*pixel;
  const inset = 12*pixel;
  const visible = {x:viewport.x+inset,y:viewport.y+inset,width:viewport.width-2*inset,height:viewport.height-2*inset};
  const handles = [
    {x:pivot.x,y:bounds.y-offset},
    {x:bounds.x+bounds.width+offset,y:pivot.y},
    {x:pivot.x,y:bounds.y+bounds.height+offset},
    {x:bounds.x-offset,y:pivot.y},
  ];
  const compact = [
    {x:pivot.x,y:pivot.y-offset},
    {x:pivot.x+offset,y:pivot.y},
    {x:pivot.x,y:pivot.y+offset},
    {x:pivot.x-offset,y:pivot.y},
  ];
  return {pivot,handle:[...handles,...compact].find(handle=>contains(visible,handle)) ?? handles[0]};
}

export function paintRotationWidget(ctx:CanvasRenderingContext2D,widget:RotationWidget,pixel:number) {
  const {pivot,handle,active,blocked} = widget;
  const radius = Math.hypot(handle.x-pivot.x,handle.y-pivot.y);
  const color = blocked ? '#ff9c9c' : '#fff6a5';
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.5*pixel;
  if (active) {
    ctx.save();
    ctx.globalAlpha = .55;
    ctx.setLineDash([3*pixel,4*pixel]);
    ctx.beginPath();
    ctx.arc(pivot.x,pivot.y,radius,0,2*Math.PI);
    ctx.stroke();
    ctx.restore();
    ctx.beginPath();
    for (const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1]]) {
      ctx.moveTo(pivot.x+dx*(radius-5*pixel),pivot.y+dy*(radius-5*pixel));
      ctx.lineTo(pivot.x+dx*(radius+5*pixel),pivot.y+dy*(radius+5*pixel));
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(pivot.x,pivot.y,3*pixel,0,2*Math.PI);
    ctx.fill();
  }
  const stem = active ? 1 : Math.min(1,27*pixel/radius);
  ctx.beginPath();
  ctx.moveTo(handle.x+(pivot.x-handle.x)*stem,handle.y+(pivot.y-handle.y)*stem);
  ctx.lineTo(handle.x,handle.y);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(handle.x,handle.y,11*pixel,0,2*Math.PI);
  ctx.fillStyle = '#142831';
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = `bold ${16*pixel}px system-ui`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('↻',handle.x,handle.y);
  ctx.restore();
}

export function wallHandleAt(wall: EditableRect, point: Point, worldPerPixel: number): WallEdge | undefined {
  const radius = 10 * worldPerPixel;
  return wallHandles(wall, worldPerPixel)
    .filter(({center}) => Math.abs(center.x - point.x) <= radius && Math.abs(center.y - point.y) <= radius)
    .sort((a, b) => Math.hypot(a.center.x - point.x, a.center.y - point.y) -
      Math.hypot(b.center.x - point.x, b.center.y - point.y))[0]?.edge;
}

export function resizeObstacle(wall:Obstacle, edge:WallEdge, delta:Point, arena:Pick<Rect,'width'|'height'>) {
  if (!wall.rotation) return resizeWallEdge(wall,edge,delta,arena);
  const local = rotateOffset(delta,-wall.rotation);
  const next = {...wall};
  if (edge==='left' || edge==='right') {
    next.width = Math.max(Math.min(.1,wall.width),wall.width+(edge==='left' ? -local.x : local.x));
  } else {
    next.height = Math.max(Math.min(.1,wall.height),wall.height+(edge==='top' ? -local.y : local.y));
  }
  const offset = rotateOffset({
    x:(next.width-wall.width)*(edge==='left' ? -.5 : .5),
    y:(next.height-wall.height)*(edge==='top' ? -.5 : .5),
  },wall.rotation);
  const center = rectCenter(wall);
  next.x = center.x+offset.x-next.width/2;
  next.y = center.y+offset.y-next.height/2;
  return fitObstacle(next,arena) ?? wall;
}

export function resizeWallEdge(wall: Rect, edge: WallEdge, delta: Point, arena: {width: number; height: number}): Rect {
  const right = wall.x + wall.width;
  const bottom = wall.y + wall.height;
  const minWidth = Math.min(.1, wall.width);
  const minHeight = Math.min(.1, wall.height);
  const next = {...wall};

  switch (edge) {
    case 'left':
      next.x = Math.max(0, Math.min(right - minWidth, wall.x + delta.x));
      next.width = right - next.x;
      break;
    case 'right':
      next.width = Math.max(minWidth, Math.min(arena.width - wall.x, wall.width + delta.x));
      break;
    case 'top':
      next.y = Math.max(0, Math.min(bottom - minHeight, wall.y + delta.y));
      next.height = bottom - next.y;
      break;
    case 'bottom':
      next.height = Math.max(minHeight, Math.min(arena.height - wall.y, wall.height + delta.y));
      break;
  }
  return next;
}
