import {directionBetween,modeFor,roomGoal,vector,type Point,type RoomDefinition} from '../domain/model.ts';
import type {SimulationState} from '../simulation/engine.ts';
import type {TraceRun} from '../simulation/trace-scoring.ts';
import { sampleHead } from './head.ts';
import { paintRotationWidget, rotationWidget, wallHandles } from './wall-handles.ts';
import { obstacleCorners } from '../domain/obstacles.ts';
import { defaultColors, type Colors } from './colors.ts';
import { arenaBackdrop, paintArena, paintWall } from './arena.ts';
import { snakeCornerJoins } from './snake-corners.ts';
import { paintBoostEffect } from './boost-effect.ts';
import { paintFood, paintFoodPull } from './food.ts';
import { foodEnabled } from '../physics/calibrated-profile.ts';
import { paintGoal, paintMode, paintTraceRecording, type EditorOverlay } from './modes.ts';
export type SnakeDisplayMode = 'snake' | 'both' | 'xray';

export type Transform={scale:number;ox:number;oy:number};
const targetColors = ['#ff9b72','#df9cff','#ffcf72'];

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
export function fitTraceReview(path:Point[], width:number, height:number, dpr:number, trace:TraceRun|null):Transform {
  const {x,y,width:goalWidth,height:goalHeight} = trace?.endpoint ?? {...path[0],width:0,height:0};
  let left = x, right = x+goalWidth, top = y, bottom = y+goalHeight;
  for (const points of [trace?.points ?? [],path]) {
    for (const point of points) {
      left = Math.min(left,point.x);
      right = Math.max(right,point.x);
      top = Math.min(top,point.y);
      bottom = Math.max(bottom,point.y);
    }
  }
  const scale = Math.min(
    Math.max(1,width-48*dpr) / Math.max(1,right-left),
    Math.max(1,height*.72-48*dpr) / Math.max(1,bottom-top),
  );
  return {scale,ox:width/2-(left+right)*scale/2,oy:height/2-(top+bottom)*scale/2};
}
export function world(t:Transform,p:Point):Point{return{x:t.ox+p.x*t.scale,y:t.oy+p.y*t.scale};}
export function inverse(t:Transform,p:Point):Point{return{x:(p.x-t.ox)/t.scale,y:(p.y-t.oy)/t.scale};}
export function paint(ctx:CanvasRenderingContext2D,room:RoomDefinition,t:Transform,run?:SimulationState|null,selected?:string|null,handlePixelSize?:number,appearance?:{colors:Colors;displayMode:SnakeDisplayMode;devicePixelRatio:number;editor?:EditorOverlay}){
const colors = appearance?.colors ?? defaultColors;
const dpr = appearance?.devicePixelRatio ?? 1;
const displayMode = appearance?.displayMode ?? 'snake';
const modePixel = dpr / t.scale;
const targets = run?.passiveTargets?.map(({snake},index)=>({snake,color:targetColors[index%targetColors.length],
  width:snake.profile.growth.thicknessForLength(snake.bodyState.targetLength)})) ?? [];
const playerWidth = run?.profile.growth.thicknessForLength(run.bodyState.targetLength) ?? 0;
const sourceStyle = (snake:SimulationState) => snake.activeBoost?.kind!=='snake' ? undefined
  : snake.activeBoost.id===run?.snakeId ? {width:playerWidth,color:colors.body}
  : targets.find(target=>target.snake.snakeId===snake.activeBoost?.id);
const playerBelow = room.playerLayer==='below';
const paintPlayer = (snake:SimulationState) => {
  ctx.save();
  if (snake.freestyleSession && snake.result) ctx.globalAlpha *= .42;
  paintSnake(ctx,snake,t,playerWidth,displayMode,dpr,colors.wallBorder,colors.body,colors.tracer,colors.tracerHead,sourceStyle(snake));
  ctx.restore();
};
ctx.fillStyle = arenaBackdrop;
ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
ctx.save();
ctx.translate(t.ox,t.oy);
ctx.scale(t.scale,t.scale);
const editor = Boolean(handlePixelSize);
paintArena(ctx,room.arena,t,modePixel,editor,colors.wallBorder);
if (modeFor(room)==='navigation' && room.goal) paintGoal(ctx,room.goal,modePixel,colors.endpoint);
if (run && playerBelow) paintPlayer(run);
const joins = displayMode==='xray' ? undefined : snakeCornerJoins(room.obstacles);
for (const wall of room.obstacles) paintWall(ctx,wall,t,modePixel,editor,wall.id===selected,displayMode,joins?.get(wall.id));
const pastePreview = appearance?.editor?.pastePreview;
if (editor && pastePreview) {
  const [first,...corners] = obstacleCorners(pastePreview);
  ctx.save();
  ctx.fillStyle = '#a5beff28';
  ctx.strokeStyle = '#a5beff';
  ctx.lineWidth = 1.5*modePixel;
  ctx.setLineDash([5*modePixel,4*modePixel]);
  ctx.beginPath();
  ctx.moveTo(first.x,first.y);
  for (const corner of corners) ctx.lineTo(corner.x,corner.y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
const traceReview = run?.result && run.trace;
if (!traceReview) paintMode(ctx,room,run,modePixel,colors,appearance?.editor);
if (appearance?.editor?.groupOutlines?.length || appearance?.editor?.selectionBox) {
  const {groupOutlines,selectionBox} = appearance.editor;
  ctx.save();
  ctx.lineWidth = 2*modePixel;
  ctx.strokeStyle = '#fff6a5';
  for (const [first,...corners] of groupOutlines ?? []) {
    ctx.beginPath();
    ctx.moveTo(first.x,first.y);
    for (const corner of corners) ctx.lineTo(corner.x,corner.y);
    ctx.closePath();
    ctx.stroke();
  }
  if (selectionBox) {
    const {x,y,width,height} = selectionBox;
    ctx.fillStyle = '#92b7ff33';
    ctx.strokeStyle = '#92b7ff';
    ctx.setLineDash([5*modePixel,4*modePixel]);
    ctx.fillRect(x,y,width,height);
    ctx.strokeRect(x,y,width,height);
  }
  ctx.restore();
}
const selectedWall = handlePixelSize && room.obstacles.find(wall => wall.id === selected);
const goal = handlePixelSize && roomGoal(room);
if (handlePixelSize) {
  const pixel = handlePixelSize / t.scale;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${15 * pixel}px system-ui`;
  ctx.lineWidth = pixel;
  const arena = appearance?.editor?.arenaSelected && {x:0,y:0,...room.arena};
  for (const [rectangle,color] of [[goal,appearance?.editor?.goalSelected ? '#fff6a5' : colors.endpoint],[selectedWall,'#fff6a5'],
    [arena,'#fff6a5']] as const) {
    if (!rectangle) continue;
    for (const {edge, center} of wallHandles(rectangle, pixel)) {
      const half = 9 * pixel;
      ctx.fillStyle = '#142831';
      ctx.fillRect(center.x - half, center.y - half, 2 * half, 2 * half);
      ctx.strokeStyle = color;
      ctx.strokeRect(center.x - half, center.y - half, 2 * half, 2 * half);
      ctx.fillStyle = color;
      ctx.save();
      ctx.translate(center.x,center.y);
      ctx.rotate(('rotation' in rectangle ? Number(rectangle.rotation ?? 0) : 0)*Math.PI/180);
      ctx.fillText(edge === 'left' || edge === 'right' ? '↔' : '↕',0,0);
      ctx.restore();
    }
  }
}
paintFood(ctx,t,foodEnabled || appearance?.editor ? room.food : undefined,run);
const tracer = modeFor(room)==='tracer';
if (!run && (!tracer || appearance?.editor)) {
  const trace = tracer ? room.trace : undefined;
  const spawn = trace?.[0] ?? room.spawn;
  const direction = trace && trace.length>=2 ? directionBetween(trace[0],trace[1]) : room.spawn.direction;
  const heading = vector[direction];
  const radius = tracer ? 6*modePixel : .22;
  ctx.fillStyle = '#f6c874';
  ctx.beginPath();
  ctx.arc(spawn.x,spawn.y,radius,0,Math.PI*2);
  ctx.fill();
  if (appearance?.editor?.spawnSelected) {
    ctx.beginPath();
    ctx.arc(spawn.x,spawn.y,radius+4*modePixel,0,Math.PI*2);
    ctx.strokeStyle = '#fff6a5';
    ctx.lineWidth = 2*modePixel;
    ctx.stroke();
  }
  ctx.strokeStyle = '#f6c874';
  ctx.lineWidth = 2/t.scale;
  ctx.beginPath();
  ctx.moveTo(spawn.x,spawn.y);
  ctx.lineTo(spawn.x+heading.x*.9,spawn.y+heading.y*.9);
  ctx.stroke();
}
if (!run) for (const [index,bot] of (room.bots ?? []).entries()) {
  const {x,y} = bot;
  const heading = vector[bot.direction];
  const radius = Math.max(.14,5*modePixel);
  const color = targetColors[index%targetColors.length];
  const tip = {x:x+heading.x*radius*2.8,y:y+heading.y*radius*2.8};
  const wing = radius*.65;
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2*modePixel;
  ctx.beginPath();
  ctx.arc(x,y,radius,0,Math.PI*2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x,y);
  ctx.lineTo(tip.x,tip.y);
  ctx.moveTo(tip.x-wing*(heading.x+heading.y),tip.y-wing*(heading.y-heading.x));
  ctx.lineTo(tip.x,tip.y);
  ctx.lineTo(tip.x-wing*(heading.x-heading.y),tip.y-wing*(heading.y+heading.x));
  ctx.stroke();
  if (appearance?.editor?.botIds?.includes(bot.id)) {
    ctx.beginPath();
    ctx.arc(x,y,radius+4*modePixel,0,Math.PI*2);
    ctx.strokeStyle = '#fff6a5';
    ctx.stroke();
  }
  ctx.restore();
}
if (run) {
  for (const {snake,color,width} of targets) {
    if (!snake.result) paintSnake(ctx,snake,t,width,displayMode,dpr,colors.wallBorder,color,color,'#fff0e2',sourceStyle(snake));
  }
  if (!playerBelow) paintPlayer(run);

  paintFoodPull(ctx,run);
  if (traceReview) paintMode(ctx,room,run,modePixel,colors,appearance?.editor);
  if (run.recordedPath) paintTraceRecording(ctx,run,modePixel,colors.traveledPath);

  const crashes = [run.result,...targets.map(({snake})=>snake.result)];
  for (const crash of crashes) if (crash?.kind === 'death') {
    const {x,y} = crash.position;
    const radius = 5 * modePixel;
    ctx.save();
    ctx.globalAlpha = 0.68;
    ctx.beginPath();
    ctx.moveTo(x-radius,y-radius);
    ctx.lineTo(x+radius,y+radius);
    ctx.moveTo(x+radius,y-radius);
    ctx.lineTo(x-radius,y+radius);
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.75 * modePixel;
    ctx.strokeStyle = '#0a131a';
    ctx.stroke();
    ctx.lineWidth = 1.5 * modePixel;
    ctx.strokeStyle = '#ff6e7a';
    ctx.stroke();
    ctx.restore();
  }
}
const rotation = appearance?.editor;
if (handlePixelSize && rotation?.rotationBounds) {
  const pixel = handlePixelSize/t.scale;
  const viewport = {...inverse(t,{x:0,y:0}),width:ctx.canvas.width/t.scale,height:ctx.canvas.height/t.scale};
  paintRotationWidget(ctx,rotation.rotationDrag ?? rotationWidget(rotation.rotationBounds,viewport,pixel),pixel);
}
ctx.restore();}

function paintSnake(ctx:CanvasRenderingContext2D,run:SimulationState,t:Transform,width:number,displayMode:SnakeDisplayMode,
  dpr:number,wallColor:string,bodyColor:string,tracerColor:string,headColor:string,opponent?:{width:number;color:string}) {
  const centerline = new Path2D();
  centerline.moveTo(run.head.x, run.head.y);
  for (let i = 1; i < run.body.length; i++) {
    centerline.lineTo(run.body[i].x, run.body[i].y);
  }
  ctx.lineJoin = 'round';
  if (displayMode !== 'xray') {
    ctx.strokeStyle = bodyColor;
    ctx.lineCap = 'round';
    ctx.lineWidth = width;
    ctx.stroke(centerline);
    drawHead(ctx, run.body, width);
  }
  paintBoostEffect(ctx,run,dpr/t.scale,width,wallColor,bodyColor,opponent);
  if (displayMode !== 'snake') {
    ctx.strokeStyle = tracerColor;
    ctx.lineWidth = (displayMode === 'both' ? 1.5 : 1) / t.scale;
    ctx.lineCap = 'butt';
    ctx.stroke(centerline);

    const pixel = dpr / t.scale;
    const tip = frontOfCenterline(run.head, run.body, 6 * pixel);
    ctx.save();
    ctx.strokeStyle = headColor;
    ctx.globalAlpha *= 0.45;
    ctx.lineWidth = 3 * pixel;
    ctx.lineCap = 'round';
    ctx.shadowColor = headColor;
    ctx.shadowBlur = 4*dpr;
    ctx.stroke(tip);
    ctx.restore();

    ctx.strokeStyle = headColor;
    ctx.stroke(tip);
  }

}
