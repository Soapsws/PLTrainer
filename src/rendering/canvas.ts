import {vector,type Direction,type Point,type RoomDefinition} from '../domain/model.ts';
import type {SimulationState} from '../simulation/engine.ts';
export type Transform={scale:number;ox:number;oy:number};

/** Cosmetic tip: overlaps the centerline stroke so no gap can appear. */
function drawHead(ctx:CanvasRenderingContext2D,head:Point,direction:Direction,width:number,visualAngle?:number){
  const angle:Record<Direction,number>={right:0,down:Math.PI/2,left:Math.PI,up:-Math.PI/2};
  // Keep the rounded tip at the centerline head. Rotating an offset tip made
  // its visible position jump backward by 1.45 body widths on each turn.
  ctx.save();ctx.translate(head.x,head.y);ctx.rotate(visualAngle??angle[direction]);ctx.translate(-1.45*width,0);
  ctx.fillStyle='#65f4d5';ctx.beginPath();
  ctx.moveTo(-2.5*width,-.5*width);
  ctx.lineTo(-.65*width,-.5*width);
  ctx.quadraticCurveTo(-.1*width,-.95*width,.35*width,-.95*width);
  ctx.quadraticCurveTo(1.45*width,-.95*width,1.45*width,0);
  ctx.quadraticCurveTo(1.45*width,.95*width,.35*width,.95*width);
  ctx.quadraticCurveTo(-.1*width,.95*width,-.65*width,.5*width);
  ctx.lineTo(-2.5*width,.5*width);ctx.closePath();ctx.fill();ctx.restore();
}

export function fit(room:RoomDefinition,w:number,h:number,pad=25):Transform{const scale=Math.max(0.1,Math.min((w-pad*2)/room.arena.width,(h-pad*2)/room.arena.height));return {scale,ox:(w-room.arena.width*scale)/2,oy:(h-room.arena.height*scale)/2};}
export function world(t:Transform,p:Point):Point{return{x:t.ox+p.x*t.scale,y:t.oy+p.y*t.scale};}
export function inverse(t:Transform,p:Point):Point{return{x:(p.x-t.ox)/t.scale,y:(p.y-t.oy)/t.scale};}
export function paint(ctx:CanvasRenderingContext2D,room:RoomDefinition,t:Transform,run?:SimulationState|null,lastDeath?:Point|null,selected?:string|null,visualHeadAngle?:number){const w=ctx.canvas.width,h=ctx.canvas.height;ctx.clearRect(0,0,w,h);ctx.fillStyle='#0a131a';ctx.fillRect(0,0,w,h);ctx.save();ctx.translate(t.ox,t.oy);ctx.scale(t.scale,t.scale);ctx.fillStyle='#101e27';ctx.fillRect(0,0,room.arena.width,room.arena.height);ctx.strokeStyle='#203743';ctx.lineWidth=1/t.scale;for(let x=1;x<room.arena.width;x++){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,room.arena.height);ctx.stroke()}for(let y=1;y<room.arena.height;y++){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(room.arena.width,y);ctx.stroke()}ctx.strokeStyle='#89a5b6';ctx.lineWidth=2/t.scale;ctx.strokeRect(0,0,room.arena.width,room.arena.height);
if(room.goal){ctx.fillStyle='#a3edb52a';ctx.fillRect(room.goal.x,room.goal.y,room.goal.width,room.goal.height);ctx.strokeStyle='#a3edb5';ctx.lineWidth=2/t.scale;ctx.strokeRect(room.goal.x,room.goal.y,room.goal.width,room.goal.height)}
for(const o of room.obstacles){ctx.fillStyle='#31434c';ctx.fillRect(o.x,o.y,o.width,o.height);ctx.strokeStyle=o.id===selected?'#fff6a5':o.boostable?'#73eece':'#9aaeb7';ctx.lineWidth=(o.id===selected?4:2)/t.scale;ctx.setLineDash(o.boostable?[]:[0.25,0.16]);ctx.strokeRect(o.x,o.y,o.width,o.height);ctx.setLineDash([])}
if(!run){const s=room.spawn,v=vector[s.direction];ctx.fillStyle='#f6c874';ctx.beginPath();ctx.arc(s.x,s.y,0.22,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#f6c874';ctx.lineWidth=2/t.scale;ctx.beginPath();ctx.moveTo(s.x,s.y);ctx.lineTo(s.x+v.x*0.9,s.y+v.y*0.9);ctx.stroke()}
if(lastDeath){ctx.strokeStyle='#ff6e7a';ctx.lineWidth=2/t.scale;ctx.beginPath();ctx.moveTo(lastDeath.x-.28,lastDeath.y-.28);ctx.lineTo(lastDeath.x+.28,lastDeath.y+.28);ctx.moveTo(lastDeath.x+.28,lastDeath.y-.28);ctx.lineTo(lastDeath.x-.28,lastDeath.y+.28);ctx.stroke()}
if(run){if(run.activeBoost&&!run.result){ctx.strokeStyle='rgba(118,240,215,0.46)';ctx.lineWidth=1.5/t.scale;ctx.beginPath();ctx.moveTo(run.head.x,run.head.y);ctx.lineTo(run.activeBoost.point.x,run.activeBoost.point.y);ctx.stroke()}const width=run.profile.dimensions.thicknessForLength(run.profile.dimensions.initialLength(run.config));ctx.strokeStyle='#65f4d5';ctx.lineJoin='miter';ctx.lineCap='round';ctx.lineWidth=width;ctx.beginPath();run.body.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.stroke();drawHead(ctx,run.head,run.direction,width,visualHeadAngle)}ctx.restore();}
