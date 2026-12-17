import type { Point } from '../domain/model.ts';
import type { SimulationState } from '../simulation/engine.ts';
import type { Transform } from './canvas.ts';

const pelletRadius = .12;
const entryDuration = .55;
const pullDuration = .28;

function tintSeed({x,y}:Point) {
  const hash = Math.imul(Math.round(x*65536),0x9e3779b1) ^ Math.imul(Math.round(y*65536),0x85ebca6b);
  return ((hash ^ (hash >>> 16)) >>> 0) / 2**32;
}

function drawPellet(ctx:CanvasRenderingContext2D, center:Point, radius:number, hue:number, angle:number) {
  if (radius <= 0) return;
  const haloRadius = 1.8*radius;
  const halo = ctx.createRadialGradient(center.x,center.y,radius*.6,center.x,center.y,haloRadius);
  halo.addColorStop(0,`hsl(${hue} 100% 57% / .40)`);
  halo.addColorStop(1,`hsl(${hue} 100% 57% / 0)`);
  ctx.fillStyle = halo;
  ctx.fillRect(center.x-haloRadius,center.y-haloRadius,2*haloRadius,2*haloRadius);

  ctx.save();
  ctx.translate(center.x,center.y);
  ctx.rotate(angle);
  const body = ctx.createLinearGradient(-radius,-radius,radius,radius);
  body.addColorStop(0,`hsl(${hue} 100% 79%)`);
  body.addColorStop(.45,`hsl(${hue} 93% 54%)`);
  body.addColorStop(1,`hsl(${hue} 77% 24%)`);

  ctx.beginPath();
  for (let i=0;i<6;i++) {
    const corner = Math.PI*i/3;
    const x = radius*Math.cos(corner), y = radius*Math.sin(corner);
    if (i===0) ctx.moveTo(x,y);
    else ctx.lineTo(x,y);
  }
  ctx.closePath();
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = `hsl(${hue} 100% 78% / .76)`;
  ctx.lineWidth = radius*.12;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-radius*.50,-radius*.35);
  ctx.lineTo(0,-radius*.62);
  ctx.lineTo(radius*.42,-radius*.36);
  ctx.strokeStyle = `hsl(${hue} 100% 91% / .84)`;
  ctx.stroke();
  ctx.restore();
}

export function paintFood(ctx:CanvasRenderingContext2D, transform:Transform, placed:readonly Point[]|undefined,
  run?:SimulationState|null) {
  const {scale,ox,oy} = transform;
  const {width,height} = ctx.canvas;
  const age = run?.time ?? 0;
  const entry = run && !run.room.countdown ? Math.min(1,age/entryDuration) : 1;
  const entryScale = Math.sin(Math.sqrt(entry)*Math.PI*.75)/Math.SQRT1_2;
  const padding = pelletRadius*3*scale;

  for (const point of (run ? run.bodyState.food : placed) ?? []) {
    const x = point.x*scale+ox, y = point.y*scale+oy;
    if (x+padding < 0 || x-padding > width || y+padding < 0 || y-padding > height) continue;
    const seed = tintSeed(point);
    const pulse = 1+.07*Math.sin(age*3+seed*2*Math.PI);
    drawPellet(ctx,point,pelletRadius*entryScale*pulse,seed*360,seed*Math.PI+age*.4);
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
    drawPellet(ctx,center,pelletRadius*(1+.28*Math.sin(Math.PI*progress))*Math.sqrt(fade),hue,progress*3);
    ctx.restore();
  }
}
