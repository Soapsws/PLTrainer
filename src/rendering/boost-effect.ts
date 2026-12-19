import { vector, type Point } from '../domain/model.ts';
import { obstacleLocal, type RotatedRect } from '../domain/obstacles.ts';
import { segmentRectFraction } from '../physics/geometry.ts';
import type { SimulationState } from '../simulation/engine.ts';
import { surfaceEdgeWidth } from './arena.ts';
import { obstacleColor } from './colors.ts';

type BoostEffectThresholds = { dualFlare:number; surfaceFlare:number };
export const boostEffectThresholds:Readonly<BoostEffectThresholds> = {
  dualFlare: .25, // Saturation of Cal v1's charge accumulation rate.
  surfaceFlare: .60, // Provisional visual breakpoint.
};

export const boostEffectStyle = {
  // Width is measured across the flare's base. Length runs toward the opposite contact.
  surface: { widthPerStroke:2.6, lengthPerStroke:2.8, nearGapFraction:.82, middleGapFraction:.5 },
  player: { widthPerStroke:2.6, lengthPerStroke:2.0, nearGapFraction:.88 },
  minimumFlareWidthPixels:4,
  minimumColorLuma:.52,
  coreWhiteMix:.54,
};

type RGB = [number,number,number];

export function boostEffectPalette(surfaceColor:string) {
  const hex = Number.parseInt(surfaceColor.slice(1),16);
  const source:RGB = [hex>>16&255,hex>>8&255,hex&255];
  const floor = boostEffectStyle.minimumColorLuma;
  const luma = (.2126*source[0]+.7152*source[1]+.0722*source[2])/255;
  const gain = luma>0 && luma<floor ? Math.min(floor/luma,255/Math.max(...source)) : 1;
  const brightened = source.map(channel=>channel*gain) as RGB;
  const brightLuma = luma*gain;
  const floorMix = brightLuma<floor ? (floor-brightLuma)/(1-brightLuma) : 0;
  const lightened = (rgb:RGB, amount:number) => rgb.map(channel=>Math.round(channel+(255-channel)*amount)) as RGB;
  const glow = lightened(brightened,floorMix);
  return {glow,core:lightened(glow,boostEffectStyle.coreWhiteMix)};
}

const rgba = (rgb:RGB, alpha:number) => `rgba(${rgb.join(',')},${alpha})`;

export function activeBoostEffect(run:Pick<SimulationState,'activeBoost'|'manualBoost'|'profile'|'result'|'time'>,
  thresholds:BoostEffectThresholds = boostEffectThresholds) {
  const source = run.activeBoost;
  if (!source || run.manualBoost || run.result || run.time<=0) return null;
  const fraction = source.distance / run.profile.boost.distance;
  if (!Number.isFinite(fraction) || fraction<0 || fraction>1) return null;
  const regime = fraction<=thresholds.dualFlare ? 'dual-flare' :
    fraction<=thresholds.surfaceFlare ? 'surface-flare' : 'arc';
  return {point:source.point,kind:source.kind,regime};
}

function drawArc(ctx:CanvasRenderingContext2D, head:Point, surface:Point, axis:Point,
  span:number, pixel:number, time:number, {glow,core}:ReturnType<typeof boostEffectPalette>) {
  const segments = Math.min(10,Math.max(5,Math.ceil(span/(7*pixel))));
  const amplitude = Math.min(span*.18,4.5*pixel);
  ctx.beginPath();
  ctx.moveTo(head.x,head.y);
  for (let i=1;i<segments;i++) {
    const t = i/segments;
    const flicker = .65*Math.sin(i*2.7-time*51) + .35*Math.sin(i*5.1+time*37);
    const offset = amplitude*Math.sin(t*Math.PI)*flicker;
    ctx.lineTo(head.x+axis.x*span*t-axis.y*offset,head.y+axis.y*span*t+axis.x*offset);
  }
  ctx.lineTo(surface.x,surface.y);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = rgba(glow,.18);
  ctx.lineWidth = 6*pixel;
  ctx.stroke();
  ctx.strokeStyle = rgba(glow,.72);
  ctx.lineWidth = 2.5*pixel;
  ctx.stroke();
  ctx.strokeStyle = rgba(core,1);
  ctx.lineWidth = .85*pixel;
  ctx.stroke();
}

function drawFlare(ctx:CanvasRenderingContext2D, from:Point, angle:number, length:number,
  halfWidth:number, palette:ReturnType<typeof boostEffectPalette>) {
  ctx.save();
  ctx.translate(from.x,from.y);
  ctx.rotate(angle);
  const glow = ctx.createLinearGradient(0,0,length,0);
  glow.addColorStop(0,rgba(palette.glow,.88));
  glow.addColorStop(.43,rgba(palette.glow,.57));
  glow.addColorStop(1,rgba(palette.glow,0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.moveTo(0,-halfWidth);
  ctx.quadraticCurveTo(length*.17,-halfWidth*.75,length,0);
  ctx.quadraticCurveTo(length*.17,halfWidth*.75,0,halfWidth);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = rgba(palette.core,.87);
  ctx.beginPath();
  ctx.moveTo(0,-halfWidth*.32);
  ctx.quadraticCurveTo(length*.23,-halfWidth*.32,length*.63,0);
  ctx.quadraticCurveTo(length*.23,halfWidth*.32,0,halfWidth*.32);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function facingSurface(box:RotatedRect, contact:Point, axis:Point):Point {
  // Start outside the visible shape even when the player's head overlaps it.
  const reach = Math.hypot(box.width,box.height)+1;
  const outside = {x:contact.x-axis.x*reach,y:contact.y-axis.y*reach};
  const entry = segmentRectFraction(obstacleLocal(box,outside),obstacleLocal(box,contact),box);
  if (entry===null) return contact;
  const offset = (1-entry)*reach;
  return {x:contact.x-axis.x*offset,y:contact.y-axis.y*offset};
}

export function paintBoostEffect(ctx:CanvasRenderingContext2D, run:SimulationState, pixel:number,
  playerWidth:number, surfaceColor:string, snakeColor=surfaceColor,opponent?:{width:number;color:string}) {
  const effect = activeBoostEffect(run);
  if (!effect) return;
  const {head,time} = run;
  const {point,kind,regime} = effect;
  const dx = point.x-head.x, dy = point.y-head.y;
  const distance = Math.hypot(dx,dy);
  const heading = vector[run.direction];
  const axis = distance>0 ? {x:dx/distance,y:dy/distance} : {x:-heading.y,y:heading.x};
  const angle = Math.atan2(axis.y,axis.x);
  const pulse = 1+.12*Math.sin(time*36);
  const obstacle = kind==='obstacle' ? run.room.obstacles.find(wall=>wall.id===run.activeBoost?.id) : undefined;
  const segment = obstacle?.kind==='snake-segment' ? obstacle : undefined;
  const stroke = kind==='snake' ? opponent?.width ?? pixel : segment?.height ?? surfaceEdgeWidth(kind,pixel);
  const border = stroke/2;
  const contact = obstacle ? facingSurface(segment ? segment : {
    ...obstacle,x:obstacle.x-border,y:obstacle.y-border,
    width:obstacle.width+stroke,height:obstacle.height+stroke,
  },point,axis) : {x:point.x-axis.x*border,y:point.y-axis.y*border};
  const player = {x:head.x+axis.x*playerWidth/2,y:head.y+axis.y*playerWidth/2};
  const span = (contact.x-player.x)*axis.x+(contact.y-player.y)*axis.y;
  const palette = boostEffectPalette(kind==='snake' ? opponent?.color ?? snakeColor
    : obstacle ? obstacleColor(obstacle,segment ? 'color' : 'borderColor') : surfaceColor);
  const {surface,player:playerStyle,minimumFlareWidthPixels} = boostEffectStyle;
  const minimumWidth = minimumFlareWidthPixels*pixel;
  const flareSpan = span>0 ? span : 4*pixel;

  ctx.save();
  if (regime!=='dual-flare' && span>0) drawArc(ctx,player,contact,axis,span,pixel,time,palette);
  if (regime!=='arc') {
    const gapFraction = regime==='dual-flare' ? surface.nearGapFraction : surface.middleGapFraction;
    const length = Math.min(flareSpan*gapFraction,stroke*surface.lengthPerStroke*pulse);
    drawFlare(ctx,contact,angle+Math.PI,length,Math.max(minimumWidth,stroke*surface.widthPerStroke)*pulse/2,palette);
  }
  if (regime==='dual-flare') {
    const length = Math.min(flareSpan*playerStyle.nearGapFraction,playerWidth*playerStyle.lengthPerStroke*pulse);
    drawFlare(ctx,player,angle,length,Math.max(minimumWidth,playerWidth*playerStyle.widthPerStroke)*pulse/2,palette);
  }
  ctx.restore();
}
