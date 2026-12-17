import { clientCoordinatesPerWorldUnit } from '../physics/world-units.ts';
import type { Obstacle, Rect, RoomDefinition } from '../domain/model.ts';
import type { Colors } from './colors.ts';
import type { Transform } from './canvas.ts';

export const arenaBackdrop = '#062a32';
const floorColor = '#031a24';
// The reference scales its 32-client-coordinate dot pitch by 0.65.
// A trainer unit is 50 client coordinates.
const dotSpacing = 32 * .65 / clientCoordinatesPerWorldUnit;
const dotResolution = 64;
const dotsPerTile = 4;
const floorPatterns = new WeakMap<CanvasRenderingContext2D, CanvasPattern>();

function floorPattern(ctx:CanvasRenderingContext2D) {
  const cached = floorPatterns.get(ctx);
  if (cached) return cached;

  // Use a procedural pattern anchored in world space so it follows the arena
  // at every camera position and zoom level.
  const tile = document.createElement('canvas');
  tile.width = tile.height = dotsPerTile * dotResolution;
  const texture = tile.getContext('2d')!;
  for (let row = 0; row < dotsPerTile; row++) {
    for (let column = 0; column < dotsPerTile; column++) {
      const accented = (column + 3*row) % 5 === 0;
      texture.fillStyle = accented ? '#05222d' : '#031c27';
      texture.beginPath();
      texture.arc((column+.5)*dotResolution,(row+.5)*dotResolution,dotResolution*.36,0,Math.PI*2);
      texture.fill();
    }
  }

  const pattern = ctx.createPattern(tile,'repeat');
  if (pattern) {
    pattern.setTransform(new DOMMatrix().scale(dotSpacing/dotResolution));
    floorPatterns.set(ctx,pattern);
  }
  return pattern;
}

export function surfaceEdgeWidth(kind:'boundary'|'obstacle', pixel:number, editor = false, selected = false) {
  const worldWidth = kind==='boundary' ? .09 : .058;
  const editorWidth = (kind==='boundary' ? 1.5 : 1.25)*pixel;
  return Math.min(8*pixel,Math.max((selected ? 2.5 : 1)*pixel,editor ? editorWidth : worldWidth));
}

function paintEdge(ctx:CanvasRenderingContext2D, box:Rect, color:string, pixel:number,
  core:number, blur:number, dashed = false) {
  const {x,y,width,height} = box;
  ctx.save();
  ctx.lineJoin = 'round';
  if (pixel <= 1/7) {
    // Canvas shadow blur uses device pixels independently of the transform.
    ctx.shadowColor = '#176dff';
    ctx.shadowBlur = blur*pixel*ctx.getTransform().a;
    ctx.strokeStyle = dashed ? '#306ecc6b' : '#478dffcc';
    ctx.lineWidth = core+pixel;
    ctx.strokeRect(x,y,width,height);
    ctx.shadowBlur = 0;
  }
  if (dashed) ctx.setLineDash([Math.max(6*pixel,core*2.3),Math.max(4*pixel,core*1.5)]);
  ctx.strokeStyle = color;
  ctx.lineWidth = core;
  ctx.strokeRect(x,y,width,height);
  ctx.restore();
}

export function paintArena(ctx:CanvasRenderingContext2D, arena:RoomDefinition['arena'], t:Transform,
  pixel:number, editor:boolean, border:string) {
  const {width,height} = arena;
  ctx.fillStyle = floorColor;
  ctx.fillRect(0,0,width,height);
  if (pixel <= dotSpacing/4) {
    const pattern = floorPattern(ctx);
    if (pattern) {
      const left = (width-dotSpacing)/2, top = (height-dotSpacing)/2;
      ctx.save();
      ctx.translate(left,top);
      ctx.fillStyle = pattern;
      ctx.fillRect(-left,-top,width,height);
      ctx.restore();
    }
  }
  if (editor && pixel <= 1/7) {
    const left = Math.max(0,-t.ox/t.scale);
    const top = Math.max(0,-t.oy/t.scale);
    const right = Math.min(width,(ctx.canvas.width-t.ox)/t.scale);
    const bottom = Math.min(height,(ctx.canvas.height-t.oy)/t.scale);
    if (left < right && top < bottom) {
      ctx.beginPath();
      for (let x = Math.max(1,Math.ceil(left)); x < right; x++) {
        ctx.moveTo(x,top);
        ctx.lineTo(x,bottom);
      }
      for (let y = Math.max(1,Math.ceil(top)); y < bottom; y++) {
        ctx.moveTo(left,y);
        ctx.lineTo(right,y);
      }
      ctx.strokeStyle = '#a2d9eb20';
      ctx.lineWidth = pixel;
      ctx.stroke();
    }
  }

  paintEdge(ctx,{x:0,y:0,width,height},border,pixel,surfaceEdgeWidth('boundary',pixel,editor),editor ? 8 : 15);
}

export function paintWall(ctx:CanvasRenderingContext2D, wall:Obstacle, colors:Colors, t:Transform,
  pixel:number, editor:boolean, selected:boolean) {
  const {x,y,width,height} = wall;
  const margin = 24*pixel;
  if (x+width < -t.ox/t.scale-margin || y+height < -t.oy/t.scale-margin ||
    x > (ctx.canvas.width-t.ox)/t.scale+margin || y > (ctx.canvas.height-t.oy)/t.scale+margin) return;
  ctx.fillStyle = colors.wall;
  ctx.fillRect(x,y,width,height);
  paintEdge(ctx,wall,colors.wallBorder,pixel,surfaceEdgeWidth('obstacle',pixel,editor,selected),editor ? 8 : 11,!wall.boostable);
}
