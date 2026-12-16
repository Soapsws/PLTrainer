import {vector,type Point,type RoomDefinition} from '../domain/model.ts';
import type {SimulationState} from '../simulation/engine.ts';
import { sampleHead } from './head.ts';
import { wallHandles } from './wall-handles.ts';
import { defaultColors, type Colors } from './colors.ts';
export type SnakeDisplayMode = 'snake' | 'both' | 'tracer';

export type Transform={scale:number;ox:number;oy:number};

function drawHead(ctx: CanvasRenderingContext2D, body: readonly Point[], width: number) {
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  for (const { x, y, radius } of sampleHead(body, width)) {
    ctx.moveTo(x + radius, y);
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
  }
  ctx.fill();
}

function frontOfCenterline(head: Point, body: readonly Point[], remaining: number): Path2D {
  const path = new Path2D();
  path.moveTo(head.x, head.y);
  let from = head;
  for (let i = 1; i < body.length && remaining > 0; i++) {
    const to = body[i];
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    if (length > remaining) {
      const fraction = remaining / length;
      path.lineTo(from.x + fraction * dx, from.y + fraction * dy);
      break;
    }
    path.lineTo(to.x, to.y);
    remaining -= length;
    from = to;
  }
  return path;
}

export function fit(room:RoomDefinition,w:number,h:number,pad=25):Transform{const scale=Math.max(0.1,Math.min((w-pad*2)/room.arena.width,(h-pad*2)/room.arena.height));return {scale,ox:(w-room.arena.width*scale)/2,oy:(h-room.arena.height*scale)/2};}
export function world(t:Transform,p:Point):Point{return{x:t.ox+p.x*t.scale,y:t.oy+p.y*t.scale};}
export function inverse(t:Transform,p:Point):Point{return{x:(p.x-t.ox)/t.scale,y:(p.y-t.oy)/t.scale};}
export function paint(ctx:CanvasRenderingContext2D,room:RoomDefinition,t:Transform,run?:SimulationState|null,selected?:string|null,handlePixelSize?:number,appearance?:{colors:Colors;displayMode:SnakeDisplayMode;devicePixelRatio:number}){const colors=appearance?.colors??defaultColors;const w=ctx.canvas.width,h=ctx.canvas.height;ctx.clearRect(0,0,w,h);ctx.fillStyle='#0a131a';ctx.fillRect(0,0,w,h);ctx.save();ctx.translate(t.ox,t.oy);ctx.scale(t.scale,t.scale);ctx.fillStyle='#101e27';ctx.fillRect(0,0,room.arena.width,room.arena.height);ctx.strokeStyle='#203743';ctx.lineWidth=1/t.scale;for(let x=1;x<room.arena.width;x++){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,room.arena.height);ctx.stroke()}for(let y=1;y<room.arena.height;y++){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(room.arena.width,y);ctx.stroke()}ctx.strokeStyle=colors.wallBorder;ctx.lineWidth=2/t.scale;ctx.strokeRect(0,0,room.arena.width,room.arena.height);
if(room.goal){ctx.fillStyle='#a3edb52a';ctx.fillRect(room.goal.x,room.goal.y,room.goal.width,room.goal.height);ctx.strokeStyle='#a3edb5';ctx.lineWidth=2/t.scale;ctx.strokeRect(room.goal.x,room.goal.y,room.goal.width,room.goal.height)}
for(const o of room.obstacles){ctx.fillStyle=colors.wall;ctx.fillRect(o.x,o.y,o.width,o.height);ctx.strokeStyle=colors.wallBorder;ctx.lineWidth=(o.id===selected?4:2)/t.scale;ctx.setLineDash(o.boostable?[]:[0.25,0.16]);ctx.strokeRect(o.x,o.y,o.width,o.height);ctx.setLineDash([])}
const selectedWall = handlePixelSize && room.obstacles.find(wall => wall.id === selected);
if (selectedWall && handlePixelSize) {
  const pixel = handlePixelSize / t.scale;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${15 * pixel}px system-ui`;
  ctx.lineWidth = pixel;
  for (const {edge, center} of wallHandles(selectedWall, pixel)) {
    const half = 9 * pixel;
    ctx.fillStyle = '#142831';
    ctx.fillRect(center.x - half, center.y - half, 2 * half, 2 * half);
    ctx.strokeStyle = '#fff6a5';
    ctx.strokeRect(center.x - half, center.y - half, 2 * half, 2 * half);
    ctx.fillStyle = '#fff6a5';
    ctx.fillText(edge === 'left' || edge === 'right' ? '↔' : '↕', center.x, center.y);
  }
}
const food = run ? run.referenceTick.food : room.food;
if (food?.length) {
  ctx.fillStyle = '#f6c874';
  ctx.beginPath();
  for (const { x, y } of food) {
    ctx.moveTo(x + 0.07, y);
    ctx.arc(x, y, 0.07, 0, 2 * Math.PI);
  }
  ctx.fill();
}
if(!run){const s=room.spawn,v=vector[s.direction];ctx.fillStyle='#f6c874';ctx.beginPath();ctx.arc(s.x,s.y,0.22,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#f6c874';ctx.lineWidth=2/t.scale;ctx.beginPath();ctx.moveTo(s.x,s.y);ctx.lineTo(s.x+v.x*0.9,s.y+v.y*0.9);ctx.stroke()}
if (run) {
  if (run.activeBoost && !run.result) {
    ctx.strokeStyle = 'rgba(118,240,215,0.46)';
    ctx.lineWidth = 1.5 / t.scale;
    ctx.beginPath();
    ctx.moveTo(run.head.x, run.head.y);
    ctx.lineTo(run.activeBoost.point.x, run.activeBoost.point.y);
    ctx.stroke();
  }
  const centerline = new Path2D();
  centerline.moveTo(run.head.x, run.head.y);
  for (let i = 1; i < run.body.length; i++) {
    centerline.lineTo(run.body[i].x, run.body[i].y);
  }
  ctx.lineJoin = 'round';
  if (appearance?.displayMode !== 'tracer') {
    // Score sets the width immediately. The visible path may still be growing.
    const width = run.profile.dimensions.thicknessForLength(run.referenceTick.targetLength);
    ctx.strokeStyle = colors.body;
    ctx.lineCap = 'round';
    ctx.lineWidth = width;
    ctx.stroke(centerline);
    drawHead(ctx, run.body, width);
  }
  if (appearance && appearance.displayMode !== 'snake') {
    ctx.strokeStyle = colors.tracer;
    ctx.lineWidth = 1 / t.scale;
    ctx.lineCap = 'butt';
    ctx.stroke(centerline);

    const pixel = appearance.devicePixelRatio / t.scale;
    const tip = frontOfCenterline(run.head, run.body, 6 * pixel);
    ctx.save();
    ctx.strokeStyle = colors.tracerHead;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 3 * pixel;
    ctx.lineCap = 'round';
    ctx.shadowColor = colors.tracerHead;
    ctx.shadowBlur = 4 * appearance.devicePixelRatio;
    ctx.stroke(tip);
    ctx.restore();

    ctx.strokeStyle = colors.tracerHead;
    ctx.stroke(tip);
  }

  if (run.result?.kind === 'death') {
    const {x,y} = run.result.position;
    const pixel = (appearance?.devicePixelRatio ?? 1) / t.scale;
    const radius = 7 * pixel;
    ctx.beginPath();
    ctx.moveTo(x-radius,y-radius);
    ctx.lineTo(x+radius,y+radius);
    ctx.moveTo(x+radius,y-radius);
    ctx.lineTo(x-radius,y+radius);
    ctx.lineCap = 'round';
    ctx.lineWidth = 4 * pixel;
    ctx.strokeStyle = '#0a131a';
    ctx.stroke();
    ctx.lineWidth = 2 * pixel;
    ctx.strokeStyle = '#ff6e7a';
    ctx.stroke();
  }
}
ctx.restore();}
