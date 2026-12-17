import type { Point } from '../domain/model.ts';
import type { SimulationState } from '../simulation/engine.ts';
import type { Transform } from './canvas.ts';

// In the gameplay reference, the bright core spans about 36 pixels across a
// 90-pixel floor-dot pitch (0.416 trainer units).
const pelletRadius = .083;
const haloScale = .135 / pelletRadius;
const entryDuration = .55;
const pullDuration = .28;

function tintSeed({x,y}:Point) {
  const hash = Math.imul(Math.round(x*65536),0x9e3779b1) ^ Math.imul(Math.round(y*65536),0x85ebca6b);
  return ((hash ^ (hash >>> 16)) >>> 0) / 2**32;
}

function drawPellet(ctx:CanvasRenderingContext2D, {x,y}:Point, radius:number, hue:number) {
  if (radius <= 0) return;
  const haloRadius = haloScale*radius;
  const halo = ctx.createRadialGradient(x,y,radius*.6,x,y,haloRadius);
  halo.addColorStop(0,`hsl(${hue} 100% 57% / .40)`);
  halo.addColorStop(1,`hsl(${hue} 100% 57% / 0)`);
  ctx.fillStyle = halo;
  ctx.fillRect(x-haloRadius,y-haloRadius,2*haloRadius,2*haloRadius);

  const rimWidth = radius*.12;
  const halfSide = radius-rimWidth/2;
  const body = ctx.createRadialGradient(x,y,0,x,y,radius);
  body.addColorStop(0,`hsl(${hue} 90% 30%)`);
  body.addColorStop(.72,`hsl(${hue} 96% 34%)`);
  body.addColorStop(1,`hsl(${hue} 100% 48%)`);

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x-halfSide,y-halfSide,2*halfSide,2*halfSide,halfSide*.32);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = `hsl(${hue} 100% 60% / .88)`;
  ctx.lineWidth = rimWidth;
  ctx.stroke();
  ctx.restore();
}

export function paintFood(ctx:CanvasRenderingContext2D, transform:Transform, placed:readonly Point[]|undefined,
  run?:SimulationState|null) {
  const {scale,ox,oy} = transform;
  const {width,height} = ctx.canvas;
  const age = run?.time ?? 0;
  const entry = run && !run.room.countdown ? Math.min(1,age/entryDuration) : 1;
  const entryScale = entry*(2-entry);
  const padding = pelletRadius*haloScale*entryScale*scale;

  for (const point of (run ? run.bodyState.food : placed) ?? []) {
    const x = point.x*scale+ox, y = point.y*scale+oy;
    if (x+padding < 0 || x-padding > width || y+padding < 0 || y-padding > height) continue;
    drawPellet(ctx,point,pelletRadius*entryScale,tintSeed(point)*360);
  }
}

export function paintFoodPull(ctx:CanvasRenderingContext2D, run:SimulationState) {
  if (run.result) return;
  const collected = run.bodyState.collectedFood;
  for (let i=collected.length-1; i>=0; i--) {
    const point = collected[i];
    const progress = Math.max(0,(run.time-point.time)/pullDuration);
    if (progress >= 1) break;
    const pull = progress**2;
    const dx = run.head.x-point.x, dy = run.head.y-point.y;
    const center = {x:point.x+dx*pull,y:point.y+dy*pull};
    const hue = tintSeed(point)*360;
    const fade = Math.min(1,(1-progress)*4);
    const tail = Math.max(0,progress-.18)**2;

    ctx.save();
    ctx.globalAlpha = fade;
    ctx.strokeStyle = `hsl(${hue} 100% 73% / .55)`;
    ctx.lineWidth = pelletRadius*.34;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(point.x+dx*tail,point.y+dy*tail);
    ctx.lineTo(center.x,center.y);
    ctx.stroke();
    drawPellet(ctx,center,pelletRadius*Math.sqrt(fade),hue);
    ctx.restore();
  }
}
