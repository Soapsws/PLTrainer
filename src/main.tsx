let startupError='';
import React,{useEffect,useRef,useState} from 'react';import{createRoot}from'react-dom/client';
import{cloneRoom,defaultConfig,directions,maxStartingScore,newRoom,roomJSON,validateConfig,validateRoom,type Direction,type Obstacle,type Point,type Rect,type RoomDefinition,type RunConfig,type StoredRoom}from'./domain/model.ts';
import{loadRooms,makeStored,saveRooms}from'./rooms/repository.ts';import{defaultProfile}from'./physics/profile.ts';import{advanceTo,createRun,queueDirection,type SimulationState}from'./simulation/engine.ts';import{fit,inverse,paint,type SnakeDisplayMode,type Transform}from'./rendering/canvas.ts';import './style.css';
import { resizeWallEdge, wallHandleAt, type WallEdge } from './rendering/wall-handles.ts';
import { defaultColors, loadColors, saveColors, type Colors } from './rendering/colors.ts';
const button=(label:string,fn:()=>void,cls='')=><button className={cls} onClick={fn}>{label}</button>;
const displayModeLabels: Record<SnakeDisplayMode,string> = {
  snake:'Snake',
  both:'Snake + Tracer',
  tracer:'Tracer Only',
};

const nextDisplayMode = (mode:SnakeDisplayMode):SnakeDisplayMode =>
  mode === 'snake' ? 'both' : mode === 'both' ? 'tracer' : 'snake';

function CanvasView({room,run,selected,onPointer,drawRef,resetViewRef,displayMode='snake',colors=defaultColors}:{
  room:RoomDefinition;run?:SimulationState|null;selected?:string|null;
  onPointer?:(p:Point,kind:'down'|'move'|'up',worldPerPixel:number)=>string|void;
  drawRef?:React.RefObject<(()=>void)|null>;
  resetViewRef?:React.RefObject<(()=>void)|null>;
  displayMode?:SnakeDisplayMode;
  colors?:Colors;
}){
  const ref=useRef<HTMLCanvasElement>(null);
  const tr=useRef<Transform>(fit(room,800,500));
  const editable = Boolean(onPointer);
  const navigable = Boolean(resetViewRef && (!run || run.result));
  const view = useRef({zoom:1,x:0,y:0});
  const pointerDrag = useRef<{id:number; pan?:{clientX:number;clientY:number;x:number;y:number}}|null>(null);
  const appearanceRef = useRef({displayMode,colors});
  const redrawRef = useRef<(()=>void)|null>(null);
  useEffect(()=>{
    view.current = {zoom:1,x:0,y:0};
    pointerDrag.current = null;
    if (ref.current) ref.current.style.cursor = '';
  },[run]);
  useEffect(()=>{
    const c=ref.current!;
    const nominalViewport = { width: 1500, height: 850 };
    let displayedZoom: number | undefined;
    let previousSimulationTime = 0;
    const draw=()=>{
      const box=c.getBoundingClientRect(),dpr=devicePixelRatio||1;
      const w=Math.round(box.width*dpr),h=Math.round(box.height*dpr);
      if(c.width!==w||c.height!==h){c.width=w;c.height=h}
      let t = fit(room, w, h, 25 * dpr);
      if (run) {
        const length = run.referenceTick.targetLength;
        const zoomForLength = run.profile.dimensions.zoomForLength;
        const targetZoom = zoomForLength(length, nominalViewport);
        const elapsed = run.time - previousSimulationTime;
        // Dalrae closes 10% of the remaining zoom difference each rendered frame.
        // Use a 60 Hz reference cadence so the curve is stable across display rates.
        const blend = 1 - 0.9 ** (60 * elapsed);
        displayedZoom = displayedZoom === undefined
          ? targetZoom
          : displayedZoom + (targetZoom - displayedZoom) * blend;
        previousSimulationTime = run.time;
        const viewport = { width: box.width, height: box.height };
        const scale = zoomForLength(length, viewport) * displayedZoom / targetZoom * dpr;
        // Center on a device pixel so the one-pixel tracer stays crisp at the head.
        t = {
          scale,
          ox: Math.floor(w / 2) + .5 - run.head.x * scale,
          oy: Math.floor(h / 2) + .5 - run.head.y * scale,
        };
      }
      if (resetViewRef && (!run || run.result)) {
        const {zoom,x,y} = view.current;
        t = {
          scale: t.scale * zoom,
          ox: w / 2 + (t.ox - w / 2) * zoom + x * dpr,
          oy: h / 2 + (t.oy - h / 2) * zoom + y * dpr,
        };
      }
      tr.current=t;
      paint(c.getContext('2d')!,room,t,run,selected,editable ? dpr : undefined,
        {...appearanceRef.current,devicePixelRatio:dpr});
    };
    const wheel = (event: WheelEvent) => {
      if (run && !run.result) return;
      event.preventDefault();
      if (!event.deltaY || pointerDrag.current) return;
      const box = c.getBoundingClientRect();
      const dpr = devicePixelRatio || 1;
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? box.height : 1);
      const previous = view.current;
      const zoom = Math.max(.25, Math.min(12, previous.zoom * Math.exp(-delta * .002)));
      const ratio = zoom / previous.zoom;
      const x = event.clientX - box.left - c.width / (2 * dpr);
      const y = event.clientY - box.top - c.height / (2 * dpr);
      view.current = {
        zoom,
        x: x - (x - previous.x) * ratio,
        y: y - (y - previous.y) * ratio,
      };
      draw();
    };
    if (resetViewRef) {
      resetViewRef.current = () => {
        view.current = {zoom:1,x:0,y:0};
        draw();
      };
      c.addEventListener('wheel',wheel,{passive:false});
    }
    redrawRef.current=draw;
    if(run&&drawRef)drawRef.current=draw;
    draw();
    const observer=new ResizeObserver(draw);
    observer.observe(c);
    return()=>{
      observer.disconnect();
      redrawRef.current=null;
      if(drawRef?.current===draw)drawRef.current=null;
      if(resetViewRef){
        resetViewRef.current=null;
        c.removeEventListener('wheel',wheel);
      }
    };
  },[room,run,selected,drawRef,editable,resetViewRef]);
  useEffect(()=>{
    appearanceRef.current={displayMode,colors};
    redrawRef.current?.();
  },[displayMode,colors]);
  const pointer = (event: React.PointerEvent<HTMLCanvasElement>, kind: 'down'|'move'|'up') => {
    if ((!onPointer && !navigable) || !event.isPrimary) return;
    const canvas = event.currentTarget;
    const drag = pointerDrag.current;
    if (kind === 'down') {
      if (event.button !== 0 || drag) return;
    } else if (drag && drag.id !== event.pointerId) return;
    else if (kind === 'up' && !drag) return;

    if (kind === 'move' && drag?.pan) {
      view.current.x = drag.pan.x + event.clientX - drag.pan.clientX;
      view.current.y = drag.pan.y + event.clientY - drag.pan.clientY;
      redrawRef.current?.();
      return;
    }

    const box = canvas.getBoundingClientRect();
    const dpr = devicePixelRatio || 1;
    const point = inverse(tr.current, {x:(event.clientX-box.left)*dpr,y:(event.clientY-box.top)*dpr});
    const cursor = drag?.pan ? undefined : onPointer?.(point,kind,dpr/tr.current.scale);

    if (kind === 'down') {
      const pan = navigable && (!onPointer || cursor === 'grab')
        ? {clientX:event.clientX,clientY:event.clientY,x:view.current.x,y:view.current.y}
        : undefined;
      pointerDrag.current = {id:event.pointerId,pan};
      canvas.setPointerCapture(event.pointerId);
      canvas.style.cursor = pan ? 'grabbing' : cursor ?? '';
    } else {
      if (kind === 'up') pointerDrag.current = null;
      canvas.style.cursor = cursor ?? (navigable ? 'grab' : '');
    }
  };
  return <canvas ref={ref} className={navigable ? 'world navigable' : 'world'}
    onPointerDown={e=>pointer(e,'down')} onPointerMove={e=>pointer(e,'move')}
    onPointerUp={e=>pointer(e,'up')} onPointerCancel={e=>pointer(e,'up')}
    onLostPointerCapture={e=>pointer(e,'up')}/>;
}
const colorFields: {key:keyof Colors; label:string}[] = [
  {key:'body', label:'Line body'},
  {key:'tracer', label:'Tracer'},
  {key:'tracerHead', label:'Tracer head'},
  {key:'wall', label:'Wall'},
  {key:'wallBorder', label:'Wall border'},
];

function Appearance({colors,onChange,onClose}:{
  colors:Colors;
  onChange:(colors:Colors)=>void;
  onClose:()=>void;
}){
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(()=>{ref.current?.showModal()},[]);
  return <dialog ref={ref} className="modal appearance" aria-labelledby="appearance-title"
    onCancel={event=>{event.preventDefault();onClose()}}>
    <h2 id="appearance-title">Colors</h2>
    <div className="color-fields">{colorFields.map(({key,label})=>
      <label key={key}>
        {label}
        <input type="color" value={colors[key]}
          onChange={event=>onChange({...colors,[key]:event.currentTarget.value})}/>
        <span>{colors[key]}</span>
      </label>
    )}</div>
    <div className="actions">
      {button('Reset colors',()=>onChange({...defaultColors}))}
      {button('Done',onClose,'primary')}
    </div>
  </dialog>;
}

function MapDialog({map,kind,onClose,onDelete,onDownload}:{
  map:StoredRoom;
  kind:'json'|'delete';
  onClose:()=>void;
  onDelete:()=>void;
  onDownload:()=>void;
}){
  const dialog = useRef<HTMLDialogElement>(null);
  const jsonField = useRef<HTMLTextAreaElement>(null);
  const [status,setStatus] = useState('');
  const json = roomJSON(map.definition);
  useEffect(()=>{dialog.current?.showModal()},[]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(json);
      setStatus('JSON copied.');
    } catch {
      jsonField.current?.focus();
      jsonField.current?.select();
      setStatus('Clipboard unavailable. Copy the selected JSON.');
    }
  };

  return <dialog ref={dialog} className="modal appearance" aria-labelledby="map-dialog-title"
    onCancel={event=>{event.preventDefault();onClose()}}>
    <h2 id="map-dialog-title">{kind==='delete' ? 'Delete map?' : `${map.definition.name} JSON`}</h2>
    {kind==='delete' ? <>
      <p>Are you sure you want to delete <strong>{map.definition.name}</strong>?</p>
      <div className="actions">
        <button type="button" autoFocus onClick={onClose}>Cancel</button>
        {button('Delete map',onDelete,'danger')}
      </div>
    </> : <>
      <textarea ref={jsonField} className="map-json" aria-label="Map JSON" value={json} readOnly/>
      {status&&<p className="note" role="status">{status}</p>}
      <div className="actions">
        {button('Close',onClose)}
        {button('Copy JSON',copy)}
        {button('Download JSON',onDownload,'primary')}
      </div>
    </>}
  </dialog>;
}

function Settings({config,onSave,onClose}:{config:RunConfig;onSave:(c:RunConfig)=>void;onClose:()=>void}){const[d,set]=useState({...config}),[error,setError]=useState('');const ref=useRef<HTMLDivElement>(null);useEffect(()=>{ref.current?.querySelector('input')?.focus();const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();onClose()}if(e.key==='Tab'){const nodes=Array.from(ref.current!.querySelectorAll<HTMLElement>('button,input'));const i=nodes.indexOf(document.activeElement as HTMLElement);if(e.shiftKey&&i===0){nodes.at(-1)?.focus();e.preventDefault()}else if(!e.shiftKey&&i===nodes.length-1){nodes[0]?.focus();e.preventDefault()}}};window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true)},[onClose]);return <div className="shade"><div className="modal" ref={ref} role="dialog" aria-modal="true" aria-label="Player settings"><h2>Player settings</h2><label>Starting score <span>points</span><input type="number" min="0" max={maxStartingScore} step="any" value={d.startingScore} onChange={e=>set({...d,startingScore:Number(e.target.value)})}/></label><label>Additional latency <span>milliseconds</span><input type="number" min="0" max="1000" step="1" value={d.latencyMs} onChange={e=>set({...d,latencyMs:Number(e.target.value)})}/></label><p className="note">Each food pickup adds 10 points. Additional latency adds to your local input and display delay.</p>{error&&<p className="error">{error}</p>}<div className="actions">{button('Cancel',onClose)}{button('Save settings',()=>{try{onSave(validateConfig(d))}catch(e){setError((e as Error).message)}},'primary')}</div></div></div>}
type EditorDrag =
  | {kind:'wall-edge'; edge:WallEdge; start:Point; original:Obstacle}
  | {kind:'wall-move'|'wall-corner'; start:Point; original:Obstacle}
  | {kind:'goal-move'|'goal-resize'; start:Point; original:Rect}
  | {kind:'spawn'; start:Point; original:Point};

function containsPoint(rect: Rect, point: Point) {
  return point.x >= rect.x && point.x <= rect.x + rect.width &&
    point.y >= rect.y && point.y <= rect.y + rect.height;
}

function nearBottomRight(rect: Rect, point: Point, worldPerPixel: number) {
  return Math.hypot(point.x - rect.x - rect.width, point.y - rect.y - rect.height) < 10 * worldPerPixel;
}

function wallResizeCursor(edge: WallEdge) {
  return edge === 'left' || edge === 'right' ? 'ew-resize' : 'ns-resize';
}

function Editor({stored,colors,onSave,onCancel}:{stored:StoredRoom;colors:Colors;onSave:(d:RoomDefinition)=>void;onCancel:()=>void}){const[draft,setDraft]=useState(()=>cloneRoom(stored.definition)),[sel,setSel]=useState<string|null>(null),[mode,setMode]=useState<'visual'|'json'>('visual'),[json,setJson]=useState(roomJSON(stored.definition)),[error,setError]=useState(''),drag=useRef<EditorDrag|null>(null);const change=(f:(r:RoomDefinition)=>void)=>setDraft(prev=>{const next=cloneRoom(prev);f(next);return next});const selected=draft.obstacles.find(o=>o.id===sel);const setNum=(scope:'arena'|'spawn'|'goal'|'obstacle',key:string,n:number)=>change(r=>{const obj:any=scope==='obstacle'?r.obstacles.find(o=>o.id===sel):(r as any)[scope];if(obj)obj[key]=n});const beginJSON=()=>{setJson(roomJSON(draft));setMode('json');setError('')};const applyJSON=()=>{try{const d=validateRoom(JSON.parse(json));setDraft(d);setMode('visual');setError('')}catch(e){setError((e as Error).message)}};const resetViewRef=useRef<(()=>void)|null>(null);const onPointer = (point: Point, kind: 'down' | 'move' | 'up', worldPerPixel: number) => {
    if (kind === 'up') {
      drag.current = null;
      return;
    }

    const edge = selected && wallHandleAt(selected, point, worldPerPixel);
    if (kind === 'down') {
      const start = point;
      if (edge && selected) {
        drag.current = {kind:'wall-edge', edge, start, original:{...selected}};
        return wallResizeCursor(edge);
      }
      const wall = [...draft.obstacles].reverse().find(rect => containsPoint(rect, point));
      if (wall) {
        setSel(wall.id);
        const corner = nearBottomRight(wall, point, worldPerPixel);
        drag.current = {kind:corner ? 'wall-corner' : 'wall-move', start, original:{...wall}};
        return corner ? 'nwse-resize' : 'move';
      }
      if (draft.goal && containsPoint(draft.goal, point)) {
        const corner = nearBottomRight(draft.goal, point, worldPerPixel);
        drag.current = {kind:corner ? 'goal-resize' : 'goal-move', start, original:{...draft.goal}};
        setSel(null);
        return corner ? 'nwse-resize' : 'move';
      }
      setSel(null);
      if (Math.hypot(point.x - draft.spawn.x, point.y - draft.spawn.y) < 12 * worldPerPixel) {
        drag.current = {kind:'spawn', start, original:{...draft.spawn}};
        return 'move';
      }
      return 'grab';
    }

    const active = drag.current;
    if (!active) return edge ? wallResizeCursor(edge) : undefined;
    const {start, original} = active;
    const delta = {x: point.x - start.x, y: point.y - start.y};
    change(room => {
      switch (active.kind) {
        case 'wall-edge': {
          const wall = room.obstacles.find(wall => wall.id === active.original.id);
          if (wall) Object.assign(wall, resizeWallEdge(active.original, active.edge, delta, room.arena));
          break;
        }
        case 'wall-move':
        case 'wall-corner': {
          const wall = room.obstacles.find(wall => wall.id === active.original.id);
          if (!wall) break;
          if (active.kind === 'wall-move') {
            wall.x = active.original.x + delta.x;
            wall.y = active.original.y + delta.y;
          } else {
            wall.width = Math.max(.1, active.original.width + delta.x);
            wall.height = Math.max(.1, active.original.height + delta.y);
          }
          break;
        }
        case 'goal-move':
        case 'goal-resize':
          if (!room.goal) break;
          if (active.kind === 'goal-move') {
            room.goal.x = active.original.x + delta.x;
            room.goal.y = active.original.y + delta.y;
          } else {
            room.goal.width = Math.max(.1, active.original.width + delta.x);
            room.goal.height = Math.max(.1, active.original.height + delta.y);
          }
          break;
        case 'spawn':
          room.spawn.x = original.x + delta.x;
          room.spawn.y = original.y + delta.y;
          break;
      }
    });
    if (active.kind === 'wall-edge') return wallResizeCursor(active.edge);
    return active.kind === 'wall-corner' || active.kind === 'goal-resize' ? 'nwse-resize' : 'move';
  };
  const save=()=>{try{onSave(validateRoom(draft))}catch(e){setError((e as Error).message)}};const cancel=()=>{if(JSON.stringify(draft)!==JSON.stringify(stored.definition)&&!confirm('Discard unsaved map edits?'))return;onCancel()};return <div className="screen editor"><header><h1>Edit {draft.name}</h1><div className="actions">{button('Cancel',cancel)}{button('Save map',save,'primary')}</div></header><div className="editor-main"><section className="map-panel"><CanvasView room={draft} colors={colors} selected={sel} resetViewRef={resetViewRef} onPointer={mode==='visual'?onPointer:undefined}/>
          <div className="map-caption"><span>Scroll to zoom · drag empty space to pan</span>{button('Fit map',()=>resetViewRef.current?.())}</div></section><aside className="inspector"><div className="tabs">{button('Visual',()=>setMode('visual'),mode==='visual'?'active':'')}{button('JSON',beginJSON,mode==='json'?'active':'')}</div>{mode==='json'?<><textarea className="jsonbox" value={json} onChange={e=>setJson(e.target.value)} spellCheck={false}/>{button('Apply JSON to draft',applyJSON,'primary')}</>:<><label>Map name<input value={draft.name} onChange={e=>change(r=>{r.name=e.target.value})}/></label><h3>Arena</h3><div className="field-grid">{(['width','height'] as const).map(k=><label key={k}>{k}<input type="number" step="any" value={draft.arena[k]} onChange={e=>setNum('arena',k,Number(e.target.value))}/></label>)}</div><h3>Spawn</h3><div className="field-grid">{(['x','y'] as const).map(k=><label key={k}>{k}<input type="number" step="any" value={draft.spawn[k]} onChange={e=>setNum('spawn',k,Number(e.target.value))}/></label>)}</div><label>Direction<select value={draft.spawn.direction} onChange={e=>change(r=>{r.spawn.direction=e.target.value as Direction})}>{directions.map(d=><option key={d}>{d}</option>)}</select></label><h3>Goal</h3>{draft.goal?<><RectFields value={draft.goal} onChange={(k,n)=>setNum('goal',k,n)}/>{button('Remove goal',()=>change(r=>{r.goal=null}))}</>:button('Add goal',()=>change(r=>{r.goal={x:Math.max(1,r.arena.width-6),y:Math.max(1,r.arena.height/2-2),width:2,height:4}}))}<h3>Walls</h3>{button('Add wall',()=>{const id=crypto.randomUUID();change(r=>r.obstacles.push({id,x:Math.max(1,r.arena.width/2-1),y:Math.max(1,r.arena.height/2-2),width:2,height:4,boostable:true}));setSel(id)},'primary')}{selected&&<div className="selected"><h4>Selected wall</h4><RectFields value={selected} onChange={(k,n)=>setNum('obstacle',k,n)}/><label className="check"><input type="checkbox" checked={selected.boostable} onChange={e=>change(r=>{r.obstacles.find(o=>o.id===sel)!.boostable=e.target.checked})}/> Boostable edges</label>{button('Delete wall',()=>{change(r=>{r.obstacles=r.obstacles.filter(o=>o.id!==sel)});setSel(null)})}</div>}</>}{error&&<p className="error">{error}</p>}</aside></div></div>}
function RectFields({value,onChange}:{value:Rect;onChange:(k:keyof Rect,n:number)=>void}){return <div className="field-grid">{(['x','y','width','height'] as const).map(k=><label key={k}>{k}<input type="number" step="any" value={value[k]} onChange={e=>onChange(k,Number(e.target.value))}/></label>)}</div>}
function App(){const[rooms,setRooms]=useState<StoredRoom[]>(()=>{try{return loadRooms()}catch(e){startupError=(e as Error).message;return[]}}),[selectedId,setSelectedId]=useState<string|null>(null),[screen,setScreen]=useState<'home'|'editor'|'game'>('home'),[returnScreen,setReturnScreen]=useState<'home'|'game'>('home'),[modal,setModal]=useState<'settings'|'import'|'appearance'|'json'|'delete'|null>(null),[message,setMessage]=useState(startupError),[importText,setImportText]=useState(''),[run,setRun]=useState<SimulationState|null>(null),[time,setTime]=useState(0),[displayMode,setDisplayMode]=useState<SnakeDisplayMode>('snake'),[colors,setColors]=useState(loadColors),[actionMapId,setActionMapId]=useState<string|null>(null);const chosen=rooms.find(r=>r.id===(selectedId??rooms[0]?.id))??null;const save=(next:StoredRoom[])=>{try{saveRooms(next);setRooms(next);setMessage('');return true}catch(e){setMessage((e as Error).message);return false}};const update=(r:StoredRoom)=>save(rooms.map(x=>x.id===r.id?r:x));const baseTimeRef=useRef(0),paintRunRef=useRef<(()=>void)|null>(null),resetRunViewRef=useRef<(()=>void)|null>(null),resetPreviewRef=useRef<(()=>void)|null>(null);const start = (map:StoredRoom|null = chosen) => {
  if (!map) return;
  try {
    const next = createRun(map.definition,map.local.config);
    setSelectedId(map.id);
    baseTimeRef.current = performance.now()/1000;
    setRun(next);
    setTime(0);
    setScreen('game');
    setMessage('');
  } catch (error) {
    setMessage((error as Error).message);
  }
};
const openEditor = (map:StoredRoom|null = chosen) => {
  if (!map) return;
  setSelectedId(map.id);
  setReturnScreen(screen==='game' ? 'game' : 'home');
  setScreen('editor');
};
const finish=(s:SimulationState)=>{setTime(s.time);if(s.result?.kind==='death'&&chosen){update({...chosen,local:{...chosen.local,lastDeath:{...s.result.position}}})}};useEffect(() => {
  if (screen !== 'game' || !run || run.result) return;

  const startedAt = baseTimeRef.current;
  let lastUi = performance.now();
  let frame: number | undefined;
  let timer: number | undefined;

  const cancelScheduledTick = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    if (timer !== undefined) window.clearTimeout(timer);
    frame = timer = undefined;
  };

  const tick = () => {
    cancelScheduledTick();
    if (run.result) return;
    const now = performance.now();
    // Timers can be throttled in hidden tabs. Advance by the full elapsed
    // time so the simulator still sweeps the path and finds any collision.
    advanceTo(run, now / 1000 - startedAt);
    if (!document.hidden) paintRunRef.current?.();
    if (run.result) {
      finish(run);
      return;
    }
    if (!document.hidden && now - lastUi >= 100) {
      setTime(run.time);
      lastUi = now;
    }
    scheduleTick();
  };

  function scheduleTick() {
    if (document.hidden) timer = window.setTimeout(tick, 100);
    else frame = requestAnimationFrame(tick);
  }

  const visibilityChanged = () => {
    // A collision may already have been recorded by a hidden-tab tick.
    if (run.result) {
      if (!document.hidden) paintRunRef.current?.();
      return;
    }
    tick();
    if (!document.hidden && !run.result) setTime(run.time);
  };

  scheduleTick();
  document.addEventListener('visibilitychange', visibilityChanged);
  return () => {
    cancelScheduledTick();
    document.removeEventListener('visibilitychange', visibilityChanged);
  };
},[screen,run]);useEffect(()=>{const key=(e:KeyboardEvent)=>{if(screen!=='game'||modal||!run)return;const target=e.target as HTMLElement;if(target.closest('input,textarea,select,[contenteditable=true]'))return;if(e.code==='KeyT'&&!e.metaKey&&!e.ctrlKey&&!e.altKey){e.preventDefault();if(!e.repeat)setDisplayMode(nextDisplayMode);return}const map:Record<string,Direction>={ArrowUp:'up',KeyW:'up',ArrowDown:'down',KeyS:'down',ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right'};if(!run.result&&map[e.code]){e.preventDefault();if(!e.repeat)queueDirection(run,map[e.code],Math.max(run.time,e.timeStamp/1000-baseTimeRef.current));return}if(e.code==='KeyO'){e.preventDefault();setScreen('home');return}if(run.result){if(e.code==='Enter'){e.preventDefault();start()}else if(e.code==='KeyE'){e.preventDefault();openEditor()}else if(e.code==='KeyC'){e.preventDefault();setModal('settings')}}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[screen,modal,run,chosen]);const importRoom=(text:string)=>{try{const r=makeStored(validateRoom(JSON.parse(text))),next=[...rooms,r];if(save(next)){setSelectedId(r.id);setModal(null);setImportText('');setMessage('Map imported')}}catch(e){setMessage((e as Error).message)}};const actionMap = rooms.find(map=>map.id===actionMapId);
const openMapDialog = (map:StoredRoom, kind:'json'|'delete') => {
  setActionMapId(map.id);
  setModal(kind);
};
const closeMapDialog = () => {
  setActionMapId(null);
  setModal(null);
};
const deleteMap = (map:StoredRoom) => {
  const next = rooms.filter(item=>item.id!==map.id);
  if (!save(next)) return;
  if (chosen?.id===map.id) setSelectedId(next[0]?.id??null);
  closeMapDialog();
};
const download = (map:StoredRoom) => {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([roomJSON(map.definition)],{type:'application/json'}));
  link.href=url;
  link.download=map.definition.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};
return <>
  {screen==='home' && <div className="screen home">
    <aside className="library" aria-label="Map library">
      <header className="library-header">
        <h2>Maps</h2>
        <div className="actions compact">
          {button('New map',()=>{
            const map=makeStored(newRoom(`Map ${rooms.length+1}`));
            if(save([...rooms,map]))setSelectedId(map.id);
          },'side-brackets')}
          {button('Import map',()=>setModal('import'),'side-brackets')}
        </div>
      </header>
      <ul className="room-list">
        {rooms.map(map=><li key={map.id} className={'map-entry '+(chosen?.id===map.id?'chosen':'')}>
          <button type="button" className="room-row" aria-pressed={chosen?.id===map.id}
            onClick={()=>setSelectedId(map.id)}>{map.definition.name}</button>
          <div className="actions compact map-actions" role="group" aria-label={`Actions for ${map.definition.name}`}>
            {button('Play',()=>start(map),'primary')}
            {button('Edit',()=>openEditor(map))}
            {button('JSON',()=>openMapDialog(map,'json'))}
            {button('Colors',()=>setModal('appearance'))}
            {button('Delete',()=>openMapDialog(map,'delete'),'quiet')}
          </div>
        </li>)}
      </ul>
      <footer className="library-footer">
        <button type="button" className="side-brackets" disabled={!chosen} onClick={()=>setModal('settings')}>Player settings</button>
      </footer>
    </aside>
    <main className="home-main">
      {chosen ? <>
        <header>
          <div>
            <h1>{chosen.definition.name}</h1>
            <div className="room-size">{chosen.definition.arena.width} × {chosen.definition.arena.height} units</div>
          </div>
          {button('Fit map',()=>resetPreviewRef.current?.())}
        </header>
        <div className="preview">
          <CanvasView key={chosen.id} room={chosen.definition} colors={colors} resetViewRef={resetPreviewRef}/>
        </div>
      </> : <p className="empty">Create or import a map to begin.</p>}
    </main>
  </div>}
  {actionMap && (modal==='json' || modal==='delete') &&
    <MapDialog key={`${modal}:${actionMap.id}`} map={actionMap} kind={modal}
      onClose={closeMapDialog} onDelete={()=>deleteMap(actionMap)} onDownload={()=>download(actionMap)}/>}
  {screen==='editor'&&chosen&&<Editor key={chosen.id} stored={chosen} colors={colors} onSave={d=>{if(update({...chosen,definition:d}))setScreen(returnScreen)}} onCancel={()=>setScreen(returnScreen)}/ >}{screen==='game'&&run&&<div className="screen game"><header><div><div className="run-room">{run.room.name}</div><div className="timer">{time.toFixed(2)} <small>s</small> <small>· Score {Math.floor(run.referenceTick.score + 1e-9).toLocaleString()}</small></div></div><div className="actions compact"><button type="button" aria-keyshortcuts="T" aria-label={`Display mode: ${displayModeLabels[displayMode]}. Cycle display mode (T)`} onClick={()=>setDisplayMode(nextDisplayMode)}>{displayModeLabels[displayMode]} · T</button>{button('Colors',()=>setModal('appearance'))}{button('Maps  O',()=>setScreen('home'))}</div></header><div className="game-map"><CanvasView room={run.room} run={run} drawRef={paintRunRef} resetViewRef={resetRunViewRef} displayMode={displayMode} colors={colors}/></div>{run.result&&<div className="outcome"><div><h2>{run.result.kind==='death'?'Collision':'Completed'}</h2><p>{run.result.elapsed.toFixed(2)} s · {run.result.detail}</p></div><div className="actions">{button('Reset view',()=>resetRunViewRef.current?.())}{button('Respawn  Enter',()=>start(),'primary')}{button('Edit map  E',()=>openEditor())}{button('Configure player  C',()=>setModal('settings'))}{button('Maps  O',()=>setScreen('home'))}</div></div>}</div>}{message&&<div className="toast" role="status">{message}{button('×',()=>setMessage(''))}</div>}{modal==='settings'&&chosen&&<Settings config={chosen.local.config} onClose={()=>setModal(null)} onSave={c=>{if(update({...chosen,local:{...chosen.local,config:c}}))setModal(null)}}/>}{modal==='appearance'&&<Appearance colors={colors} onChange={next=>{setColors(next);saveColors(next)}} onClose={()=>setModal(null)}/>}{modal==='import'&&<div className="shade"><div className="modal" role="dialog" aria-modal="true" aria-label="Import map"><h2>Import map</h2><label>Upload a .json file<input type="file" accept=".json,application/json" onChange={async e=>{const f=e.target.files?.[0];if(f)importRoom(await f.text())}}/></label><label>Or paste map JSON<textarea value={importText} onChange={e=>setImportText(e.target.value)}/></label><div className="actions">{button('Cancel',()=>setModal(null))}{button('Import pasted JSON',()=>importRoom(importText),'primary')}</div></div></div>}</>};createRoot(document.getElementById('root')!).render(<App/>);
