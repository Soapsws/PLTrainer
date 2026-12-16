import type { Point, Rect } from '../domain/model.ts';

export type WallEdge = 'left' | 'right' | 'top' | 'bottom';

export function wallHandles(wall: Rect, worldPerPixel: number): {edge: WallEdge; center: Point}[] {
  const offset = 13 * worldPerPixel;
  const midX = wall.x + wall.width / 2;
  const midY = wall.y + wall.height / 2;
  return [
    {edge: 'left', center: {x: wall.x - offset, y: midY}},
    {edge: 'right', center: {x: wall.x + wall.width + offset, y: midY}},
    {edge: 'top', center: {x: midX, y: wall.y - offset}},
    {edge: 'bottom', center: {x: midX, y: wall.y + wall.height + offset}},
  ];
}

export function wallHandleAt(wall: Rect, point: Point, worldPerPixel: number): WallEdge | undefined {
  const radius = 10 * worldPerPixel;
  return wallHandles(wall, worldPerPixel)
    .filter(({center}) => Math.abs(center.x - point.x) <= radius && Math.abs(center.y - point.y) <= radius)
    .sort((a, b) => Math.hypot(a.center.x - point.x, a.center.y - point.y) -
      Math.hypot(b.center.x - point.x, b.center.y - point.y))[0]?.edge;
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
