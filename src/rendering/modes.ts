import { hotspotBounds, modeFor, traceEndpoint, type Point, type Rect, type RoomDefinition } from '../domain/model.ts';
import { hotspotPhase } from '../simulation/modes.ts';
import type { SimulationState } from '../simulation/engine.ts';

export type EditorOverlay = {tracePreview?:Point; traceHandles?:boolean; hotspotHandles?:boolean; hotspotId?:string; pastePreview?:Rect|null};
export const traceReviewColors = {target:'#adadff', traveled:'#ffd16f'};

export function paintGoal(ctx:CanvasRenderingContext2D, goal:Rect, pixel:number) {
  ctx.fillStyle = '#a3edb52a';
  ctx.fillRect(goal.x,goal.y,goal.width,goal.height);
  ctx.strokeStyle = '#a3edb5';
  ctx.lineWidth = 2*pixel;
  ctx.strokeRect(goal.x,goal.y,goal.width,goal.height);
}

export function paintTraceRecording(ctx:CanvasRenderingContext2D, run:SimulationState, pixel:number) {
  if (!run.recordedPath) return;
  const points = run.result ? run.recordedPath : [...run.recordedPath,run.head];
  if (points.length < 2) return;
  ctx.save();
  ctx.strokeStyle = traceReviewColors.traveled;
  ctx.lineWidth = 2 * pixel;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  strokeRoute(ctx,points);
  ctx.restore();
}

function strokeRoute(ctx:CanvasRenderingContext2D, points:readonly Point[]) {
  ctx.beginPath();
  ctx.moveTo(points[0].x,points[0].y);
  for (let i=1; i<points.length; i++) ctx.lineTo(points[i].x,points[i].y);
  ctx.stroke();
}

export function paintMode(ctx:CanvasRenderingContext2D, room:RoomDefinition, run:SimulationState|null|undefined,
  pixel:number, editor?:EditorOverlay) {
  const mode = modeFor(room);
  if (mode === 'tracer' && room.trace?.length) {
    const start = room.trace[0];
    const end = room.trace.at(-1)!;
    const endpoint = run?.trace?.endpoint ?? traceEndpoint(room.trace,room.arena);
    const review = run?.result ? run.trace : null;
    ctx.save();
    if (endpoint) paintGoal(ctx,endpoint,pixel);
    ctx.lineWidth = (review ? 5 : 2) * pixel;
    ctx.strokeStyle = traceReviewColors.target;
    ctx.fillStyle = traceReviewColors.target;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    ctx.setLineDash(review ? [8*pixel,5*pixel] : [5*pixel,4*pixel]);
    strokeRoute(ctx,room.trace);
    if (editor?.tracePreview) {
      ctx.strokeStyle = '#f6c874';
      ctx.beginPath();
      ctx.moveTo(end.x,end.y);
      ctx.lineTo(editor.tracePreview.x,editor.tracePreview.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const point of editor?.traceHandles ? room.trace : [start]) {
      ctx.beginPath();
      ctx.arc(point.x,point.y,4*pixel,0,Math.PI*2);
      ctx.fill();
    }
    if (review && review.traveledPath.length > 1) {
      ctx.strokeStyle = traceReviewColors.traveled;
      ctx.lineCap = 'round';
      ctx.lineWidth = 2 * pixel;
      strokeRoute(ctx,review.traveledPath);
    }
    ctx.restore();
  }
  if (mode === 'survival') {
    const hotspots = room.hotspots ?? [];
    for (const spot of hotspots) {
      const phase = run ? hotspotPhase(spot,run.time) : null;
      if (phase?.kind === 'idle') continue;

      ctx.save();
      ctx.lineWidth = (editor?.hotspotId === spot.id ? 2 : 1) * pixel;
      ctx.strokeStyle = phase?.kind === 'active' ? '#ff6879' : '#ffc082';
      const box = hotspotBounds(spot);
      if (phase?.kind === 'active') {
        ctx.fillStyle = '#d8405680';
        ctx.fillRect(box.x,box.y,box.width,box.height);
      } else if (phase?.kind === 'warning' && phase.progress > 0) {
        const bloom = hotspotBounds(spot,phase.progress);
        ctx.fillStyle = '#ff9a597c';
        ctx.fillRect(bloom.x,bloom.y,bloom.width,bloom.height);
      } else if (editor?.hotspotHandles && !phase) {
        ctx.fillStyle = '#ffc08224';
        ctx.fillRect(box.x,box.y,box.width,box.height);
      }
      ctx.strokeRect(box.x,box.y,box.width,box.height);
      ctx.restore();
    }
    if (editor?.hotspotHandles) {
      ctx.save();
      for (const spot of hotspots) {
        ctx.fillStyle = editor.hotspotId === spot.id ? '#fff6a5' : '#ffc082';
        ctx.fillRect(spot.x+spot.radius-4*pixel,spot.y+spot.radius-4*pixel,8*pixel,8*pixel);
        ctx.fillRect(spot.x-2*pixel,spot.y-2*pixel,4*pixel,4*pixel);
      }
      ctx.restore();
    }
  }
}
