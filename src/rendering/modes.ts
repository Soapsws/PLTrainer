import { hotspotBounds, modeFor, roomGoal, type Point, type Rect, type RoomDefinition } from '../domain/model.ts';
import { hotspotPhase } from '../simulation/modes.ts';
import type { SimulationState } from '../simulation/engine.ts';
import type { Colors } from './colors.ts';
import type { RotationWidget, WallEdge } from './wall-handles.ts';

export type EditorOverlay = {tracePreview?:Point; traceHandles?:boolean; hotspotHandles?:boolean; hotspotId?:string; pastePreview?:Rect & {rotation?:number}|null; goalSelected?:boolean; spawnSelected?:boolean; botIds?:string[]; arenaSelected?:boolean; arenaResize?:{edge:WallEdge; arena:RoomDefinition['arena']}|null; groupOutlines?:Point[][]; selectionBox?:Rect|null; rotationBounds?:Rect; rotationDrag?:RotationWidget|null};

export function paintGoal(ctx:CanvasRenderingContext2D, goal:Rect, pixel:number, color:string) {
  ctx.fillStyle = color+'2a';
  ctx.fillRect(goal.x,goal.y,goal.width,goal.height);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2*pixel;
  ctx.strokeRect(goal.x,goal.y,goal.width,goal.height);
}

export function paintTraceRecording(ctx:CanvasRenderingContext2D, run:SimulationState, pixel:number, color:string) {
  if (!run.result || !run.recordedPath || run.recordedPath.length < 2) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2 * pixel;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  strokeRoute(ctx,run.recordedPath);
  ctx.restore();
}

function strokeRoute(ctx:CanvasRenderingContext2D, points:readonly Point[]) {
  ctx.beginPath();
  ctx.moveTo(points[0].x,points[0].y);
  for (let i=1; i<points.length; i++) ctx.lineTo(points[i].x,points[i].y);
  ctx.stroke();
}

export function paintMode(ctx:CanvasRenderingContext2D, room:RoomDefinition, run:SimulationState|null|undefined,
  pixel:number, colors:Colors, editor?:EditorOverlay) {
  const mode = modeFor(room);
  if (mode === 'tracer') {
    const endpoint = run?.trace?.endpoint ?? roomGoal(room);
    ctx.save();
    if (endpoint) paintGoal(ctx,endpoint,pixel,colors.endpoint);
    ctx.restore();
  }
  if (mode === 'tracer' && room.trace?.length) {
    const start = room.trace[0];
    const end = room.trace.at(-1)!;
    const review = run?.result ? run.trace : null;
    ctx.save();
    ctx.lineWidth = (review ? 5 : 2) * pixel;
    ctx.strokeStyle = colors.targetPath;
    ctx.fillStyle = colors.targetPath;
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
      ctx.strokeStyle = colors.traveledPath;
      ctx.lineCap = 'round';
      ctx.lineWidth = 2 * pixel;
      strokeRoute(ctx,review.traveledPath);
    }
    ctx.restore();
  }
  if (mode === 'survival') {
    const hotspots = room.hotspots ?? [];
    for (const [index,spot] of hotspots.entries()) {
      const schedule = run?.hotspots[index];
      const phase = schedule && run ? hotspotPhase(schedule,run.time) : null;
      if (phase?.kind === 'idle') continue;

      ctx.save();
      ctx.lineWidth = (editor?.hotspotId === spot.id ? 2 : 1) * pixel;
      ctx.strokeStyle = phase?.kind === 'active' ? colors.hotspotActive : colors.hotspotWarning;
      const box = hotspotBounds(spot);
      if (phase?.kind === 'active') {
        ctx.fillStyle = colors.hotspotActive+'80';
        ctx.fillRect(box.x,box.y,box.width,box.height);
      } else if (phase?.kind === 'warning' && phase.progress > 0) {
        const bloom = hotspotBounds(spot,phase.progress);
        ctx.fillStyle = colors.hotspotWarning+'7c';
        ctx.fillRect(bloom.x,bloom.y,bloom.width,bloom.height);
      } else if (editor?.hotspotHandles && !phase) {
        ctx.fillStyle = colors.hotspotWarning+'24';
        ctx.fillRect(box.x,box.y,box.width,box.height);
      }
      ctx.strokeRect(box.x,box.y,box.width,box.height);
      ctx.restore();
    }
    if (editor?.hotspotHandles) {
      ctx.save();
      for (const spot of hotspots) {
        ctx.fillStyle = editor.hotspotId === spot.id ? '#fff6a5' : colors.hotspotWarning;
        ctx.fillRect(spot.x+spot.radius-4*pixel,spot.y+spot.radius-4*pixel,8*pixel,8*pixel);
        ctx.fillRect(spot.x-2*pixel,spot.y-2*pixel,4*pixel,4*pixel);
      }
      ctx.restore();
    }
  }
}
