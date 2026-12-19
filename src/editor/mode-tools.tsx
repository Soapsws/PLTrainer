import { useEffect, useRef, useState } from 'react';
import { maxHotspots, maxTraceVertices, modeFor, timingBounds, type Hotspot, type Point, type RoomDefinition } from '../domain/model.ts';
import { hotspotAt } from './map-clipboard.ts';
import { moveTraceCorner, pointInArena, snapTracePoint } from './trace-path.ts';
import type { EditorOverlay } from '../rendering/modes.ts';
import { CommitNumberField } from './CommitNumberField.tsx';
import { hotspotTimingError, setHotspotRepeat, setHotspotTiming } from './hotspot-fields.ts';

type Tool = 'draw'|'move'|'hotspot'|null;
type Change = (edit:(room:RoomDefinition)=>void,gesture?:symbol)=>void;

export function useModeTools(room:RoomDefinition, change:Change, visual:boolean) {
  const [tool,setTool] = useState<Tool>(null);
  const [preview,setPreview] = useState<Point>();
  const previewRef = useRef<Point|undefined>(undefined);
  const [hotspotId,setHotspotId] = useState('');
  const traceDragging = useRef(false);
  const movedCorner = useRef<{index:number; points:Point[]}|null>(null);
  const hotspotDrag = useRef<{spot:Hotspot; origin:Point; resize:boolean}|null>(null);
  const mode = modeFor(room);
  const trace = room.trace ?? [];
  const hotspots = room.hotspots ?? [];
  const hotspot = hotspots.find(spot=>spot.id===hotspotId);
  const timingError = hotspot && hotspotTimingError(hotspot);

  const updatePreview = (point?:Point) => {
    previewRef.current = point;
    setPreview(point);
  };
  const chooseTool = (next:Tool) => {
    setTool(next);
    movedCorner.current = null;
    hotspotDrag.current = null;
    traceDragging.current = false;
    updatePreview();
  };
  const addVertex = () => {
    const point = previewRef.current;
    if (!point) return;
    updatePreview();
    change(draft=>{
      const points = draft.trace;
      const last = points?.at(-1);
      if (last && points && points.length < maxTraceVertices && Math.hypot(last.x-point.x,last.y-point.y) > .001) points.push(point);
    });
  };

  useEffect(()=>{
    if (!visual || !tool) return;
    const onKey = (event:KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable]')) return;
      if (event.code === 'Escape') chooseTool(null);
      if (mode === 'tracer' && tool === 'draw' && event.code === 'Space') {
        event.preventDefault();
        if (!event.repeat) addVertex();
      }
    };
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[mode,tool,visual,change]);

  function pointer(point:Point, kind:'down'|'move'|'up', worldPerPixel:number, gesture?:symbol):string|undefined {
    if (mode === 'tracer' && tool === 'draw') {
      if (kind === 'up') traceDragging.current = false;
      if (kind === 'down') traceDragging.current = true;
      if (traceDragging.current) {
        const target = pointInArena(point,room.arena);
        const last = trace.at(-1);
        if (!last && kind === 'down') change(draft=>{draft.trace=[target]},gesture);
        else if (last) updatePreview(snapTracePoint(last,target));
      }
      return 'crosshair';
    }
    if (mode === 'tracer' && tool === 'move') {
      if (kind === 'up') {
        movedCorner.current = null;
        return 'crosshair';
      }
      if (kind === 'down') {
        const index = trace.findIndex(vertex=>Math.hypot(vertex.x-point.x,vertex.y-point.y) <= 10*worldPerPixel);
        if (index < 0) return 'grab';
        movedCorner.current = {index,points:trace};
      } else if (movedCorner.current) {
        const {index,points} = movedCorner.current;
        const next = moveTraceCorner(points,index,pointInArena(point,room.arena));
        change(draft=>{draft.trace=next},gesture);
      }
      return 'move';
    }
    if (mode === 'survival' && tool === 'hotspot') {
      if (kind === 'down' && hotspots.length < maxHotspots) {
        const spot:Hotspot = {
          ...pointInArena(point,room.arena),id:crypto.randomUUID(),
          radius:2,start:3,warning:2,active:1.5,repeat:7,
        };
        change(draft=>{(draft.hotspots ??= []).push(spot)},gesture);
        setHotspotId(spot.id);
        chooseTool(null);
      }
      return 'crosshair';
    }
    if (mode === 'survival') {
      const active = hotspotDrag.current;
      if (active && kind === 'up') {
        hotspotDrag.current = null;
        return active.resize ? 'nwse-resize' : 'move';
      }
      if (active && kind === 'move') {
        const dx = point.x-active.origin.x, dy = point.y-active.origin.y;
        change(draft=>{
          const spot = draft.hotspots?.find(item=>item.id===active.spot.id);
          if (!spot) return;
          if (active.resize) {
            spot.radius = Math.max(.05,Math.min(1000,active.spot.radius+(dx+dy)/2));
          } else {
            Object.assign(spot,pointInArena({x:active.spot.x+dx,y:active.spot.y+dy},room.arena));
          }
        },gesture);
        return active.resize ? 'nwse-resize' : 'move';
      }
      const hit = hotspotAt(room,point,worldPerPixel);
      if (hit && kind !== 'up') {
        const {spot,resize} = hit;
        if (kind === 'down') {
          setHotspotId(spot.id);
          hotspotDrag.current = {spot,origin:point,resize};
        }
        return resize ? 'nwse-resize' : 'move';
      }
    }
    return undefined;
  }

  const changeHotspot = (edit:(spot:Hotspot)=>void) => change(draft=>{
    const spot = draft.hotspots?.find(item=>item.id===hotspotId);
    if (spot) edit(spot);
  });
  const timingFields = [
    ['start','First warning'],
    ['warning','Warning duration'],
    ['active','Lethal duration'],
    ['repeat','Respawn delay'],
  ] as const;
  const overlay:EditorOverlay = {
    tracePreview: visual && tool==='draw' ? preview : undefined,
    traceHandles: visual && mode==='tracer',
    hotspotHandles: visual && mode==='survival',
    hotspotId,
  };

  const removeHotspot = () => {
    if (!hotspot) return false;
    change(draft=>{draft.hotspots=draft.hotspots?.filter(spot=>spot.id!==hotspot.id)});
    setHotspotId('');
    hotspotDrag.current = null;
    return true;
  };
  const removeLastVertex = () => {
    if (!trace.length) return false;
    updatePreview();
    change(draft=>{draft.trace?.pop()});
    return true;
  };

  const controls = mode === 'tracer' ? <>
    <div className="actions compact">
      <button type="button" aria-pressed={tool==='draw'} onClick={()=>chooseTool(tool==='draw'?null:'draw')}>Draw trace</button>
      <button type="button" aria-pressed={tool==='move'} disabled={!trace.length} onClick={()=>chooseTool(tool==='move'?null:'move')}>Move corners</button>
      {trace.length>0 && <button type="button" onClick={removeLastVertex}
        aria-keyshortcuts={tool==='draw' ? 'Backspace' : undefined}>
        Remove last{tool==='draw' && <> <em>(Backspace)</em></>}
      </button>}
    </div>
    <p className="note">{tool==='move' ? 'Drag a trace vertex to adjust its connected segments.'
      : 'Click to place the start. Drag to aim, then press Space to add each vertex.'}</p>
    {tool==='draw' && preview && <button type="button" onClick={addVertex}>Add vertex</button>}
  </> : mode === 'survival' ? <>
    {hotspots.length>0 && <p className="note">Click a hotspot to select it. Drag to move it, or drag its lower-right handle to resize it.</p>}
    <button type="button" className="side-brackets" aria-pressed={tool==='hotspot'} disabled={hotspots.length >= maxHotspots} onClick={()=>chooseTool(tool==='hotspot'?null:'hotspot')}>
      {tool==='hotspot' ? 'Cancel placement' : 'Place hotspot'}
    </button>
    {tool==='hotspot' && <p className="note">Click the map to place the hotspot.</p>}
    {hotspots.length>0 && <label>Hotspot<select value={hotspot?.id ?? ''} onChange={event=>setHotspotId(event.currentTarget.value)}>
      <option value="" disabled>Select a hotspot</option>
      {hotspots.map((spot,i)=><option key={spot.id} value={spot.id}>Hotspot {i+1}</option>)}
    </select></label>}
    {hotspot && <div className="selected" key={hotspot.id}>
      <h4>Hotspot {hotspots.indexOf(hotspot)+1}</h4>
      <div className="field-grid">
        {([['x','X'],['y','Y'],['radius','Half-size']] as const).map(([key,label])=>
          <CommitNumberField key={key} label={label} value={hotspot[key]}
            onCommit={value=>{
              const limit = key==='radius' ? 1000 : key==='x' ? room.arena.width : room.arena.height;
              if (value<=0 || value>limit || (key!=='radius' && value===limit)) return false;
              changeHotspot(spot=>{spot[key]=value});
            }}/>)}
      </div>
      <label className="check">
        <input type="checkbox" checked={hotspot.repeat!==undefined} onChange={event=>{
          const repeat = event.currentTarget.checked;
          changeHotspot(spot=>setHotspotRepeat(spot,repeat));
        }}/> Repeat hotspot
      </label>
      {timingFields.map(([key,label])=>{
        const timing = hotspot[key];
        if (timing===undefined) return null;
        const bounds = timingBounds(timing);
        return <fieldset key={key} className="inspector-subgroup hotspot-timing">
          <legend>{label} (s)</legend>
          {key==='repeat' && <p className="note">Starts when the lethal phase ends.</p>}
          <div className="field-grid">
            {([['min','Min'],['max','Max']] as const).map(([bound,caption])=>
              <CommitNumberField key={bound} label={caption} ariaLabel={`${label} ${caption.toLowerCase()}`}
                value={bounds[bound]} onCommit={value=>changeHotspot(spot=>setHotspotTiming(spot,key,bound,value))}/>)}
          </div>
        </fieldset>;
      })}
      {timingError && <p className="error" role="alert">{timingError}</p>}
      <div className="inspector-footer">
        <button type="button" className="inspector-delete" aria-keyshortcuts="Backspace" onClick={removeHotspot}>
          Remove hotspot <em>(Backspace)</em>
        </button>
      </div>
    </div>}
  </> : null;

  return {pointer,overlay,controls,hotspotId,active:tool!==null,selectHotspot:setHotspotId,removeHotspot,
    isDragging:()=>Boolean(hotspotDrag.current || movedCorner.current || traceDragging.current),
    removeDrawingVertex:()=>tool==='draw' && removeLastVertex(),reset:()=>{
    chooseTool(null);
    setHotspotId('');
  }};
}
