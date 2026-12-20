let startupError='';
import React,{useEffect,useMemo,useRef,useState} from 'react';import{createRoot}from'react-dom/client';
import {flushSync} from 'react-dom';
import { version } from '../package.json';
import { TrainerDocs } from './TrainerDocs.tsx';
import { MapDescriptionButton, MapDescriptionDialog } from './MapDescription.tsx';
import { ScreenCamDialog } from './ScreenCamDialog.tsx';
import { capturePNG,loadScreenCamSettings,saveScreenCamSettings } from './rendering/screen-cam.ts';
import{botTypeNames,cloneRoom,defaultNavigationGoal,directionBetween,hotspotBounds,directions,gameModeNames,gameModes,defaultBotRespawnDelay,maxBots,maxTraceVertices,modeFor,maxLatencyMs,maxStartingScore,newRoom,roomGoal,roomJSON,switchRoomMode,validateCountdown,validateLatency,validateRoom,validateSpeedMultiplier,validateStartingScore,type BotDefinition,type BotType,type Direction,type GameMode,type Obstacle,type Point,type Rect,type RoomDefinition,type StoredRoom}from'./domain/model.ts';
import{loadLibrary,makeStored,saveLibrary}from'./rooms/repository.ts';import{advanceTo,beginFreestyleSession,createRun,createTraceRecording,endTraceRecording,findBoostSurface,queueDirection,queueManualBoost,requestFreestyleRespawn,type SimulationState}from'./simulation/engine.ts';import{fit,fitTraceReview,inverse,paint,type SnakeDisplayMode,type Transform}from'./rendering/canvas.ts';import './style.css';
import { resizeObstacle, resizeWallEdge, rotationWidget, wallHandleAt, type RotationWidget, type WallEdge } from './rendering/wall-handles.ts';
import { fitObstacle, obstacleBounds, obstacleContains, obstacleEpsilon, rotateAround } from './domain/obstacles.ts';
import { minSnakeThickness, maxSnakeThickness } from './physics/snake-size.ts';
import { defaultColors, loadColors, type Colors } from './rendering/colors.ts';
import { snapSnakeCorner } from './rendering/snake-corners.ts';
import {useModeTools} from './editor/mode-tools.tsx';
import { CommitNumberField } from './editor/CommitNumberField.tsx';
import { ObjectColors, SelectionInspector } from './editor/SelectionInspector.tsx';
import { editObjectField,isObjectColorField,mapObjects,objectKey,objectOutline,objectsClearSpawn,objectsInBox,placeObjects,removeObjects,rotateObjects,selectionBounds,selectionRect,snappedRotation,spawnObjectFor,translateObjects,updateObjects,type MapObject,type ObjectField,type ObjectFieldValue } from './editor/object-selection.ts';
import {recordDraft,startHistory,undoDraft} from './editor/history.ts';
import {resizeArena} from './editor/arena-resize.ts';
import {moveTraceStart,pointInArena} from './editor/trace-path.ts';
import {hotspotAt,hotspotPasteAt,isEmptyPastePoint,wallPasteAt,type HotspotCopy,type WallCopy} from './editor/map-clipboard.ts';
import type {EditorOverlay} from './rendering/modes.ts';
import {liveTraceAccuracy,traceAccuracy,traceScoringVersion} from './simulation/trace-scoring.ts';
import {bestAfterRun,sameCourse} from './rooms/personal-best.ts';
import {exportLibrary,mergeLibraries,readLibraryBackup} from './rooms/library-backup.ts';
import {groupFolders,maxFolderNameLength,removeFolder,type MapFolder,type MapLibrary} from './rooms/folders.ts';
import {installPrebuiltMaps} from './rooms/prebuilt.ts';
import {formatArenaDimensions} from './physics/world-units.ts';
import { defaultTraceDifficulty, traceDifficulties, type TraceDifficulty } from './domain/model.ts';
const button = (label:string, fn:()=>void, cls='', shortcut?:string) =>
  <button type="button" className={cls} aria-keyshortcuts={shortcut} onClick={fn}>
    {label}{shortcut && <> <em>({shortcut})</em></>}
  </button>;
const displayModeLabels: Record<SnakeDisplayMode,string> = {
  snake:'Snake',
  both:'Snake + X-Ray',
  xray:'X-Ray Only',
};

const nextDisplayMode = (mode:SnakeDisplayMode):SnakeDisplayMode =>
  mode === 'snake' ? 'both' : mode === 'both' ? 'xray' : 'snake';

function CanvasView({room,run,selected,onPointer,onMapClick,onSelectionBox,drawRef,resetViewRef,allowNavigation=false,displayMode='snake',colors=defaultColors,editorOverlay}:{
  room:RoomDefinition;run?:SimulationState|null;selected?:string|null;
  onPointer?:(p:Point,kind:'down'|'move'|'up',worldPerPixel:number,shiftKey:boolean,viewport:Rect,altKey:boolean)=>string|void;
  onMapClick?:(point:Point,worldPerPixel:number,client:Point,secondary:boolean)=>void;
  onSelectionBox?:(box:Rect|null,commit:boolean)=>void;
  drawRef?:React.RefObject<(()=>void)|null>;
  resetViewRef?:React.RefObject<(()=>void)|null>;
  allowNavigation?:boolean;
  displayMode?:SnakeDisplayMode;
  colors?:Colors;
  editorOverlay?:EditorOverlay;
}){
  const ref=useRef<HTMLCanvasElement>(null);
  const tr=useRef<Transform>(fit(room,800,500));
  const editable = Boolean(onPointer);
  const navigationEnabled = allowNavigation || Boolean(resetViewRef);
  const navigable = navigationEnabled && (!run || Boolean(run.result));
  const view = useRef({zoom:1,x:0,y:0});
  const pointerDrag = useRef<{id:number; start:Point; moved:boolean; menu:boolean; pan?:Point}|null>(null);
  const boxDrag = useRef<{id:number;client:Point;start:Point}|null>(null);
  const appearanceRef = useRef({displayMode,colors,editor:editorOverlay});
  const redrawRef = useRef<(()=>void)|null>(null);
  useEffect(()=>{
    view.current = {zoom:1,x:0,y:0};
    pointerDrag.current = null;
    if (ref.current) ref.current.style.cursor = '';
  },[run]);
  useEffect(()=>{
    const c=ref.current!;
    let displayedZoom: number | undefined;
    let previousSimulationTime = 0;
    let lifeStartedAt = run?.freestyleSession?.lifeStartedAt;
    const draw=()=>{
      if (lifeStartedAt!==run?.freestyleSession?.lifeStartedAt) {
        lifeStartedAt = run?.freestyleSession?.lifeStartedAt;
        displayedZoom = undefined;
        view.current = {zoom:1,x:0,y:0};
        pointerDrag.current = null;
      }
      const box=c.getBoundingClientRect(),dpr=devicePixelRatio||1;
      const w=Math.round(box.width*dpr),h=Math.round(box.height*dpr);
      if(c.width!==w||c.height!==h){c.width=w;c.height=h}
      const resize = appearanceRef.current.editor?.arenaResize;
      let t = fit(resize ? {...room,arena:resize.arena} : room, w, h, 25 * dpr);
      const reviewPath = run?.recordedPath ?? run?.trace?.traveledPath;
      if (run?.result && reviewPath) {
        t = fitTraceReview(reviewPath,w,h,dpr,run.trace);
      } else if (run) {
        const score = run.bodyState.score;
        const camera = run.profile.camera;
        const targetZoom = camera.scaleForScore(score,camera.nominalViewport);
        const elapsed = run.time - previousSimulationTime;
        displayedZoom = displayedZoom === undefined ? targetZoom : camera.easeScale(displayedZoom,targetZoom,elapsed);
        previousSimulationTime = run.time;
        const viewport = { width:box.width, height:box.height };
        const scale = camera.scaleForScore(score,viewport) * displayedZoom / targetZoom * dpr;
        const focus = camera.focus(run.head,run.direction);
        // Center on a device pixel so the one-pixel tracer stays crisp at the head.
        t = {
          scale,
          ox: Math.floor(w / 2) + .5 - focus.x * scale,
          oy: Math.floor(h / 2) + .5 - focus.y * scale,
        };
      }
      if (navigationEnabled && (!run || run.result)) {
        const {zoom,x,y} = view.current;
        t = {
          scale: t.scale * zoom,
          ox: w / 2 + (t.ox - w / 2) * zoom + x * dpr,
          oy: h / 2 + (t.oy - h / 2) * zoom + y * dpr,
        };
      }
      if (resize?.edge==='left') t.ox += (resize.arena.width-room.arena.width)*t.scale;
      if (resize?.edge==='top') t.oy += (resize.arena.height-room.arena.height)*t.scale;
      tr.current=t;
      paint(c.getContext('2d')!,room,t,run,selected,editable ? dpr : undefined,
        {...appearanceRef.current,devicePixelRatio:dpr});
    };
    const wheel = (event: WheelEvent) => {
      if (run && !run.result) return;
      event.preventDefault();
      if (!event.deltaY || pointerDrag.current || boxDrag.current) return;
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
    }
    if(navigationEnabled)c.addEventListener('wheel',wheel,{passive:false});
    redrawRef.current=draw;
    if(run&&drawRef)drawRef.current=draw;
    draw();
    const observer=new ResizeObserver(draw);
    observer.observe(c);
    return()=>{
      observer.disconnect();
      redrawRef.current=null;
      if(drawRef?.current===draw)drawRef.current=null;
      if(resetViewRef)resetViewRef.current=null;
      if(navigationEnabled)c.removeEventListener('wheel',wheel);
    };
  },[room,run,selected,drawRef,editable,resetViewRef,navigationEnabled]);
  useEffect(()=>{
    appearanceRef.current={displayMode,colors,editor:editorOverlay};
    redrawRef.current?.();
  },[displayMode,colors,editorOverlay]);
  const mapPoint = (canvas:HTMLCanvasElement, client:Point) => {
    const box = canvas.getBoundingClientRect();
    const dpr = devicePixelRatio || 1;
    const point = inverse(tr.current,{x:(client.x-box.left)*dpr,y:(client.y-box.top)*dpr});
    const viewport = {...inverse(tr.current,{x:0,y:0}),width:canvas.width/tr.current.scale,height:canvas.height/tr.current.scale};
    return {point,worldPerPixel:dpr/tr.current.scale,viewport};
  };
  const pointer = (event: React.PointerEvent<HTMLCanvasElement>, kind: 'down'|'move'|'up'|'cancel') => {
    if ((!onPointer && !navigable) || !event.isPrimary) return;
    const canvas = event.currentTarget;
    const drag = pointerDrag.current;
    const client = {x:event.clientX,y:event.clientY};
    if (kind==='down' && event.button===2 && onSelectionBox && !drag && !boxDrag.current) {
      boxDrag.current = {id:event.pointerId,client,start:mapPoint(canvas,client).point};
      canvas.setPointerCapture(event.pointerId);
      return;
    }
    const box = boxDrag.current;
    if (box) {
      if (box.id!==event.pointerId || kind==='down') return;
      const {point,worldPerPixel} = mapPoint(canvas,client);
      const moved = Math.hypot(client.x-box.client.x,client.y-box.client.y)>=4;
      if (kind==='move') onSelectionBox?.(moved ? selectionRect(box.start,point) : null,false);
      else if (kind==='cancel' || event.button===2) {
        boxDrag.current = null;
        const commit = kind==='up' && moved;
        onSelectionBox?.(commit ? selectionRect(box.start,point) : null,commit);
        if (kind==='up' && !moved) onMapClick?.(point,worldPerPixel,client,true);
      }
      return;
    }
    if (kind === 'down') {
      if (event.button !== 0 || drag) return;
    } else if (drag && drag.id !== event.pointerId) return;
    else if ((kind==='up' || kind==='cancel') && !drag) return;

    const dx = drag ? client.x-drag.start.x : 0, dy = drag ? client.y-drag.start.y : 0;
    if (kind==='move' && drag) {
      if (drag.menu && !drag.moved && Math.hypot(dx,dy)<4) return;
      drag.moved = true;
      if (drag.pan) {
        view.current.x = drag.pan.x + dx;
        view.current.y = drag.pan.y + dy;
        redrawRef.current?.();
        return;
      }
    }

    const {point,worldPerPixel,viewport} = mapPoint(canvas,client);
    const cursor = drag?.pan ? undefined : onPointer?.(point,kind==='cancel' ? 'up' : kind,worldPerPixel,event.shiftKey,viewport,event.altKey);

    if (kind === 'down') {
      const pan = navigable && (!onPointer || cursor === 'grab')
        ? {x:view.current.x,y:view.current.y}
        : undefined;
      pointerDrag.current = {id:event.pointerId,start:client,pan,moved:false,
        menu:Boolean(onMapClick && !event.shiftKey && !event.altKey &&
          cursor!=='crosshair' && cursor!=='grabbing' && !cursor?.endsWith('-resize'))};
      canvas.setPointerCapture(event.pointerId);
      canvas.style.cursor = pan ? 'grabbing' : cursor ?? '';
    } else {
      if (kind==='up' || kind==='cancel') pointerDrag.current = null;
      if (kind==='up' && drag?.menu && !drag.moved && Math.hypot(dx,dy)<4) {
        onMapClick?.(mapPoint(canvas,drag.start).point,worldPerPixel,client,false);
      }
      canvas.style.cursor = cursor ?? (navigable ? 'grab' : '');
    }
  };
  return <canvas ref={ref} className={navigable ? 'world navigable' : 'world'}
    onPointerDown={e=>pointer(e,'down')} onPointerMove={e=>pointer(e,'move')}
    onPointerUp={e=>pointer(e,'up')} onPointerCancel={e=>pointer(e,'cancel')}
    onLostPointerCapture={e=>pointer(e,'cancel')}
    onContextMenu={onMapClick && (event=>{
      event.preventDefault();
      if (onSelectionBox || pointerDrag.current) return;
      const client = {x:event.clientX,y:event.clientY};
      const {point,worldPerPixel} = mapPoint(event.currentTarget,client);
      onMapClick(point,worldPerPixel,client,true);
    })}/>;
}
type FolderAction = {kind:'new'; parentId?:string} | {kind:'edit'; folder:MapFolder} | {kind:'move'; map:StoredRoom};

function FolderDialog({action,folders,onClose,onSave,onRemove}:{
  action:FolderAction;
  folders:MapFolder[];
  onClose:()=>void;
  onSave:(value:string,parentId?:string)=>boolean;
  onRemove?:()=>boolean;
}){
  const dialog = useRef<HTMLDialogElement>(null);
  const [name,setName] = useState(action.kind==='edit' ? action.folder.name : '');
  const [parentId,setParentId] = useState((action.kind==='move' ? action.map.folderId :
    action.kind==='edit' ? action.folder.parentId : action.parentId) ?? '');
  const [error,setError] = useState('');
  const [removing,setRemoving] = useState(false);
  useEffect(()=>{dialog.current?.showModal()},[]);

  const moving = action.kind==='move';
  const byParent = groupFolders(folders);
  const excluded = action.kind==='edit' ? action.folder.id : undefined;
  function folderOptions(parent:string|undefined, prefix=''):React.ReactNode[] {
    return (byParent.get(parent) ?? []).flatMap(folder=>{
      if (folder.id===excluded) return [];
      const path = prefix ? `${prefix} › ${folder.name}` : folder.name;
      return [<option key={folder.id} value={folder.id}>{path}</option>,...folderOptions(folder.id,path)];
    });
  }
  const title = moving ? `Move ${action.map.definition.name}` :
    action.kind==='new' ? (action.parentId ? 'New subfolder' : 'New folder') :
    removing ? 'Remove folder?' : 'Folder settings';
  function submit(event:React.FormEvent) {
    event.preventDefault();
    const saved = removing ? onRemove?.() : onSave(name.trim(),parentId || undefined);
    if (saved) onClose();
    else setError('Browser storage is unavailable or full. The library was left unchanged.');
  }

  return <dialog ref={dialog} className="modal appearance" aria-labelledby="folder-dialog-title"
    onCancel={event=>{event.preventDefault();onClose()}}>
    <form onSubmit={submit}>
      <h2 id="folder-dialog-title">{title}</h2>
      {removing ? <p>Maps and subfolders will move up one level.</p> : <>
        {!moving && <label>Folder name<input autoFocus required maxLength={maxFolderNameLength} value={name}
          onChange={event=>setName(event.currentTarget.value)}/></label>}
        <label>{moving ? 'Folder' : 'Parent folder'}
          <select autoFocus={moving} value={parentId} onChange={event=>setParentId(event.currentTarget.value)}>
            <option value="">Main list</option>
            {folderOptions(undefined)}
          </select>
        </label>
      </>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        {onRemove && !removing && button('Remove folder',()=>{setRemoving(true);setError('')},'quiet')}
        {button('Cancel',onClose)}
        <button type="submit" disabled={!moving && !removing && !name.trim()}
          className={removing ? 'danger' : 'primary'}>
          {removing ? 'Remove folder' : moving ? 'Move map' : action.kind==='new' ? 'Create folder' : 'Save folder'}
        </button>
      </div>
    </form>
  </dialog>;
}

function LibraryExportConfirm({onConfirm,onClose}:{
  onConfirm:()=>void;
  onClose:()=>void;
}){
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.showModal()},[]);
  return <dialog ref={dialog} className="modal appearance" aria-labelledby="library-export-title"
    aria-describedby="library-export-details" onCancel={event=>{event.preventDefault();onClose()}}>
    <h2 id="library-export-title">Export all maps?</h2>
    <p id="library-export-details">This backup includes every map in your library, along with folders, personal bests, stars, and colors.</p>
    <div className="actions">
      <button type="button" autoFocus onClick={onClose}>Cancel</button>
      {button('Export library',onConfirm,'primary')}
    </div>
  </dialog>;
}

function LibraryImport({onImport,onClose}:{
  onImport:(backup:MapLibrary)=>boolean;
  onClose:()=>void;
}){
  const dialog = useRef<HTMLDialogElement>(null);
  const [file,setFile] = useState<File|null>(null);
  const [error,setError] = useState('');
  const [reading,setReading] = useState(false);
  useEffect(()=>{dialog.current?.showModal()},[]);

  async function submit(event:React.FormEvent) {
    event.preventDefault();
    if (!file || reading) return;
    setReading(true);
    setError('');
    try {
      const backup = readLibraryBackup(await file.text());
      if (!dialog.current?.open) return;
      if (onImport(backup)) onClose();
      else setError('Browser storage is unavailable or full. The library was left unchanged.');
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setReading(false);
    }
  }

  return <dialog ref={dialog} className="modal appearance" aria-labelledby="library-import-title"
    onCancel={event=>{event.preventDefault();onClose()}}>
    <form onSubmit={submit}>
      <h2 id="library-import-title">Import library</h2>
      <p>Maps and folders from the backup will be added to your library. Existing maps will be kept.</p>
      <label>
        Library backup
        <input type="file" accept=".json,application/json" disabled={reading}
          onChange={event=>{setFile(event.currentTarget.files?.[0] ?? null);setError('')}}/>
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        {button('Cancel',onClose)}
        <button type="submit" className="primary" disabled={!file || reading}>Import library</button>
      </div>
    </form>
  </dialog>;
}

function downloadJSON(text:string,filename:string) {
  downloadBlob(new Blob([text],{type:'application/json'}),filename);
}

function downloadBlob(blob:Blob,filename:string) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href=url;
  link.download=filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30_000);
}

function Appearance({room,colors,onChange,onClose}:{
  room:RoomDefinition;
  colors:Colors;
  onChange:(colors:Partial<Colors>)=>void;
  onClose:()=>void;
}){
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(()=>{ref.current?.showModal()},[]);
  const mode = modeFor(room);
  const fields: [keyof Colors,string][] = [
    ['body','Line body'],['tracer','X-Ray line'],['tracerHead','X-Ray head'],['wallBorder','Arena border'],
  ];
  if ((mode==='navigation' && room.goal) || (mode==='tracer' && (room.trace?.length ?? 0)>=2)) {
    fields.push(['endpoint','Endpoint']);
  }
  if (mode==='tracer' && (room.trace?.length ?? 0)>=2) {
    fields.push(['targetPath','Target path'],['traveledPath','Your path']);
  }
  if (mode==='survival' && room.hotspots?.length) {
    fields.push(['hotspotWarning','Hotspot warning'],['hotspotActive','Active hotspot']);
  }
  return <dialog ref={ref} className="modal appearance" aria-labelledby="appearance-title"
    onCancel={event=>{event.preventDefault();onClose()}}>
    <h2 id="appearance-title">{room.name} colors</h2>
    <div className="color-fields">{fields.map(([key,label])=>
      <label key={key}>
        {label}
        <input type="color" value={colors[key]}
          onChange={event=>onChange({[key]:event.currentTarget.value})}/>
        <span>{colors[key]}</span>
      </label>
    )}</div>
    <div className="actions">
      {button('Reset colors',()=>onChange(Object.fromEntries(fields.map(([key])=>[key,defaultColors[key]]))))}
      {button('Done',onClose,'primary')}
    </div>
  </dialog>;
}

type PlayerSettings = Pick<RoomDefinition,'startingScore'|'latencyMs'|'speedMultiplier'|'countdown'|'playerLayer'|'playerSpawnMode'>;

function PlayerSettingsFields({value,freestyle,onChange}:{
  value:PlayerSettings; freestyle:boolean;
  onChange:(settings:PlayerSettings)=>void;
}){
  return <>
    <label>Starting score <span>points</span>
      <input type="number" min="0" max={maxStartingScore} step="any" value={value.startingScore ?? 0}
        onChange={event=>onChange({startingScore:Number(event.currentTarget.value)})}/>
    </label>
    <label>Additional latency <span>milliseconds</span>
      <input type="number" min="0" max={maxLatencyMs} step="any" value={value.latencyMs ?? 0}
        onChange={event=>onChange({latencyMs:Number(event.currentTarget.value)})}/>
    </label>
    <label>Speed multiplier
      <input type="number" min="0" step="any" value={value.speedMultiplier ?? 1}
        onChange={event=>onChange({speedMultiplier:Number(event.currentTarget.value)})}/>
    </label>
    <label>Countdown <span>seconds</span>
      <input type="number" min="0" step="any" value={value.countdown ?? 0}
        onChange={event=>onChange({countdown:Number(event.currentTarget.value)})}/>
    </label>
    {freestyle && <label>Respawn mode
      <select value={value.playerSpawnMode ?? 'fixed'} onChange={event=>onChange({
        playerSpawnMode:event.currentTarget.value==='random' ? 'random' : 'fixed',
      })}>
        <option value="fixed">Fixed</option>
        <option value="random">Random</option>
      </select>
    </label>}
    <label>Player layer
      <select value={value.playerLayer ?? 'above'} onChange={event=>onChange({
        playerLayer:event.currentTarget.value==='below' ? 'below' : 'above',
      })}>
        <option value="above">Above obstacles</option>
        <option value="below">Below obstacles</option>
      </select>
    </label>
  </>;
}

function PlayerSettingsDialog({definition,hasPersonalBest,onClose,onSave}:{
  definition:RoomDefinition;
  hasPersonalBest?:boolean;
  onClose:()=>void;
  onSave:(settings:PlayerSettings)=>void;
}){
  const dialog = useRef<HTMLDialogElement>(null);
  const [settings,setSettings] = useState<PlayerSettings>({
    startingScore:definition.startingScore ?? 0,latencyMs:definition.latencyMs ?? 0,
    speedMultiplier:definition.speedMultiplier ?? 1,countdown:definition.countdown ?? 0,
    playerLayer:definition.playerLayer,playerSpawnMode:definition.playerSpawnMode,
  });
  const [error,setError] = useState('');
  useEffect(()=>{dialog.current?.showModal()},[]);
  return <dialog ref={dialog} className="modal appearance" aria-labelledby="player-settings-title"
    onCancel={event=>{event.preventDefault();onClose()}}>
    <h2 id="player-settings-title">Player settings · {definition.name}</h2>
    <form onSubmit={event=>{
      event.preventDefault();
      try {
        onSave({
          startingScore:validateStartingScore(settings.startingScore),
          latencyMs:validateLatency(settings.latencyMs),
          speedMultiplier:validateSpeedMultiplier(settings.speedMultiplier),
          countdown:validateCountdown(settings.countdown),
          playerLayer:settings.playerLayer,playerSpawnMode:settings.playerSpawnMode,
        });
      }
      catch (error) { setError((error as Error).message); }
    }}>
      <PlayerSettingsFields value={settings} freestyle={modeFor(definition)==='freestyle'} onChange={next=>setSettings(previous=>({...previous,...next}))}/>
      {hasPersonalBest && !sameCourse(definition,{...definition,...settings}) &&
        <p className="note">Saving these changes resets this map’s personal best.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        {button('Cancel',onClose)}
        <button type="submit" className="primary">Save settings</button>
      </div>
    </form>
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

type EditorDrag =
  | {kind:'group-move'; start:Point; original:MapObject[]}
  | {kind:'rotate'; start:Point; original:MapObject[]; widget:RotationWidget; initialAngle:number; attempted?:number}
  | {kind:'arena-edge'; edge:WallEdge; start:Point; original:RoomDefinition}
  | {kind:'wall-edge'; edge:WallEdge; start:Point; original:Obstacle}
  | {kind:'wall-move'|'wall-corner'; start:Point; original:Obstacle}
  | {kind:'goal-move'; start:Point; original:Rect}
  | {kind:'goal-edge'; edge:WallEdge; start:Point; original:Rect}
  | {kind:'spawn'; start:Point; original:Point}
  | {kind:'trace-start'; start:Point; original:Point; points:Point[]};

function containsPoint(rect: Rect, point: Point) {
  return point.x >= rect.x && point.x <= rect.x + rect.width &&
    point.y >= rect.y && point.y <= rect.y + rect.height;
}

function onArenaBorder(arena:RoomDefinition['arena'],point:Point,pixel:number) {
  const tolerance = 6*pixel;
  return point.x >= -tolerance && point.x <= arena.width+tolerance &&
    point.y >= -tolerance && point.y <= arena.height+tolerance &&
    Math.min(Math.abs(point.x),Math.abs(point.y),Math.abs(point.x-arena.width),Math.abs(point.y-arena.height)) <= tolerance;
}

function nearBottomRight(rect: Rect, point: Point, worldPerPixel: number) {
  return Math.hypot(point.x - rect.x - rect.width, point.y - rect.y - rect.height) < 10 * worldPerPixel;
}

function wallResizeCursor(edge:WallEdge, rotation=0) {
  const angle = rotation+(edge==='left' || edge==='right' ? 0 : 90);
  const octant = ((Math.round(angle/45)%4)+4)%4;
  return ['ew-resize','nwse-resize','ns-resize','nesw-resize'][octant];
}

function ModeChangeDialog({draft,next,onCancel,onConfirm}:{
  draft:RoomDefinition;next:GameMode;onCancel:()=>void;onConfirm:()=>void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const mode = modeFor(draft);
  const vertices = draft.trace?.length ?? 0;
  const hotspots = draft.hotspots?.length ?? 0;
  const removal = {
    freestyle:null,
    navigation:draft.goal ? 'The navigation goal will be removed.' : null,
    tracer:vertices || draft.goal ? 'The target trace and its end box will be removed.' : null,
    survival:hotspots ? `${hotspots} ${hotspots===1 ? 'hotspot' : 'hotspots'} will be removed.` : null,
  }[mode];
  useEffect(()=>{ref.current?.showModal()},[]);
  return <dialog ref={ref} className="modal appearance" aria-labelledby="change-mode-title"
    onCancel={event=>{event.preventDefault();onCancel()}}>
    <h2 id="change-mode-title">Switch to {gameModeNames[next]}?</h2>
    {removal && <p>{removal}</p>}
    <p>The saved map updates when you select Save map.</p>
    <div className="actions">
      <button type="button" autoFocus onClick={onCancel}>Cancel</button>
      {button('Switch mode',onConfirm,removal ? 'danger' : 'primary')}
    </div>
  </dialog>;
}

type StartTraceRecording = (draft:RoomDefinition, apply:(points:Point[])=>void)=>void;
type MapClipboardItem = {kind:'wall';data:WallCopy} | {kind:'hotspot';data:HotspotCopy} | {kind:'group';data:MapObject[]};
const componentName = (item:MapClipboardItem) => item.kind==='wall' && item.data.kind==='snake-segment'
  ? 'snake segment' : item.kind==='group' ? item.data.length===1 ? item.data[0].kind : 'selection' : item.kind;
type ComponentMenu = {client:Point} & ({kind:'copy';item:MapClipboardItem} | {kind:'paste';point:Point});

function Editor({stored,colors,displayMode,liveFreestyle,onSave,onCancel,onRecordTrace}:{
  stored:StoredRoom;colors:Colors;displayMode:SnakeDisplayMode;
  liveFreestyle:boolean;
  onSave:(d:RoomDefinition)=>void;onCancel:()=>void;onRecordTrace:StartTraceRecording;
}) {
  const [history,setHistory] = useState(()=>startHistory(stored.definition));
  const {draft,json:draftJSON} = history.present;
  const [sel,setSel] = useState<string|null>(null);
  const [goalSelected,setGoalSelected] = useState(false);
  const [botId,setBotId] = useState<string|null>(null);
  const [placementPicker,setPlacementPicker] = useState<'bot'|'obstacle'|null>(null);
  const newObjectHeading = useRef<HTMLHeadingElement>(null);
  const focusNewObject = useRef(false);
  const [spawnSelected,setSpawnSelected] = useState(false);
  const [groupKeys,setGroupKeys] = useState<string[]>([]);
  const [arenaSelected,setArenaSelected] = useState(false);
  const [arenaResize,setArenaResize] = useState<EditorOverlay['arenaResize']>(null);
  const [marquee,setMarquee] = useState<Rect|null>(null);
  const [rotationDrag,setRotationDrag] = useState<RotationWidget|null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const [mode,setMode] = useState<'visual'|'json'>('visual');
  const [jsonOverride,setJson] = useState<string|null>(null);
  const json = jsonOverride ?? draftJSON;
  const [nameEdit,setNameEdit] = useState<string|null>(null);
  const [showPlayerSettings,setShowPlayerSettings] = useState(false);
  const [showDescription,setShowDescription] = useState(false);
  const [error,setError] = useState('');
  const drag = useRef<EditorDrag|null>(null);
  const gesture = useRef<symbol|undefined>(undefined);

  const change = (edit:(room:RoomDefinition)=>void,group?:symbol) => setHistory(previous=>{
    const next = cloneRoom(previous.present.draft);
    edit(next);
    return recordDraft(previous,next,group);
  });
  const selected = draft.obstacles.find(wall=>wall.id===sel);
  const selectedBot = draft.bots?.find(bot=>bot.id===botId);
  const selectedIsSegment = selected?.kind==='snake-segment';
  const editSelectedWall = (edit:(wall:Obstacle)=>Obstacle) => change(room=>{
    const index = room.obstacles.findIndex(wall=>wall.id===sel);
    if (index<0) return;
    const next = edit(room.obstacles[index]);
    room.obstacles[index] = fitObstacle(next,room.arena) ?? next;
  });
  const setNum = (scope:'arena'|'obstacle',key:string,value:number) => change(room=>{
    const target = scope==='arena' ? room.arena : room.obstacles.find(wall=>wall.id===sel);
    if (target) Object.assign(target,{[key]:value});
  });
  const tools = useModeTools(draft,change,mode==='visual');
  const gameMode = modeFor(draft);
  const tracePoints = gameMode==='tracer' ? draft.trace : undefined;
  const traceStart = tracePoints?.[0];
  const spawnObject = spawnObjectFor(draft);
  const spawn = spawnObject.value;
  const goal = roomGoal(draft);
  const objects = mapObjects(draft);
  const groupObjects = objects.filter(object=>groupKeys.includes(objectKey(object)));
  const selection = groupKeys.length ? groupObjects : objects.filter(object=>object.kind==='wall' ? object.value.id===sel
    : object.kind==='hotspot' ? object.value.id===tools.hotspotId : object.kind==='spawn' ? spawnSelected : object.kind==='bot' ? object.value.id===botId : goalSelected);
  const copyableGroup = groupObjects.filter(object=>object.kind!=='spawn');
  const rotationObjects:MapObject[] = groupObjects.length>1 ? groupObjects : selected ? [{kind:'wall',value:selected}]
    : selectedBot ? [{kind:'bot',value:selectedBot}]
    : goalSelected && gameMode==='navigation' && goal ? [{kind:'goal',value:goal}] : [];
  const rotationBounds = !tools.active && rotationObjects.length ? selectionBounds(rotationObjects) : undefined;
  const selectObjects = (next:MapObject[]) => {
    const single = next.length===1 ? next[0] : undefined;
    tools.reset();
    setArenaSelected(false);
    setGroupKeys(next.length>1 ? next.map(objectKey) : []);
    setSel(single?.kind==='wall' ? single.value.id : null);
    tools.selectHotspot(single?.kind==='hotspot' ? single.value.id : '');
    setGoalSelected(single?.kind==='goal');
    setBotId(single?.kind==='bot' ? single.value.id : null);
    setPlacementPicker(null);
    setSpawnSelected(single?.kind==='spawn');
  };
  const [copiedItem,setCopiedItem] = useState<MapClipboardItem|null>(null);
  const [componentMenu,setComponentMenu] = useState<ComponentMenu|null>(null);
  const componentMenuRef = useRef<HTMLDivElement>(null);
  const createObject = (type:BotType|'wall'|'snake-segment') => {
    const bot = type!=='wall' && type!=='snake-segment';
    const id = crypto.randomUUID();
    const {width,height} = draft.arena;
    const botCount = draft.bots?.length ?? 0;
    const shape = type==='snake-segment' ? {width:Math.min(4,width),height:minSnakeThickness}
      : {width:Math.min(2,width),height:Math.min(4,height)};
    if (bot ? botCount>=maxBots : draft.obstacles.length>=500 || shape.height>height) return;
    const prototype:MapObject = bot
      ? {kind:'bot',value:{id,type,x:width/2,y:height/2,direction:'right',spawnMode:'fixed',
        respawnDelay:defaultBotRespawnDelay,startingScore:0}}
      : {kind:'wall',value:{id,boostable:true,kind:type==='snake-segment' ? type : undefined,...shape,
        x:(width-shape.width)/2,y:(height-shape.height)/2}};
    // Prefer the center and try nearby points before moving toward the edges.
    const fractions = [.5,.4,.6,.3,.7,.2,.8,.1,.9];
    const candidates = fractions.flatMap(x=>fractions.map(y=>({x:x*width,y:y*height})))
      .sort((a,b)=>Math.hypot(a.x/width-.5,a.y/height-.5)-Math.hypot(b.x/width-.5,b.y/height-.5));
    let placed:MapObject|undefined;
    for (const point of candidates) {
      const object = placeObjects(draft,[prototype],point)?.[0];
      if (object?.kind==='wall' && draft.obstacles.some(wall=>wall.x===object.value.x && wall.y===object.value.y &&
          wall.width===object.value.width && wall.height===object.value.height && (wall.rotation ?? 0)===0)) continue;
      if (object) {placed=object;break}
    }
    if (!placed || (placed.kind!=='bot' && placed.kind!=='wall')) {
      setError(bot ? 'No clear spot was found for the bot.' : 'No clear spot was found for the obstacle.');
      return;
    }
    const object = placed;
    change(room=>{
      if (object.kind==='bot') (room.bots ??= []).push(object.value);
      else room.obstacles.push(object.value);
    });
    focusNewObject.current = true;
    selectObjects([object]);
    setComponentMenu(null);
    setError('');
  };
  useEffect(()=>{
    if (!focusNewObject.current || !newObjectHeading.current) return;
    focusNewObject.current = false;
    newObjectHeading.current.scrollIntoView({block:'nearest'});
    newObjectHeading.current.focus({preventScroll:true});
  },[sel,botId]);

  const pastePoint = componentMenu?.kind==='paste' ? componentMenu.point : null;
  const wallPlacement = pastePoint && copiedItem?.kind==='wall' ? wallPasteAt(draft,copiedItem.data,pastePoint) : null;
  const hotspotPlacement = pastePoint && copiedItem?.kind==='hotspot' ? hotspotPasteAt(draft,copiedItem.data,pastePoint) : null;
  const groupPlacement = pastePoint && copiedItem?.kind==='group' ? placeObjects(draft,copiedItem.data,pastePoint) : null;
  const pastePreview = hotspotPlacement ? hotspotBounds(hotspotPlacement) : groupPlacement ? selectionBounds(groupPlacement) : wallPlacement;
  const canPaste = copiedItem && (copiedItem.kind!=='hotspot' || gameMode==='survival');
  const wallAt = (point:Point) => [...draft.obstacles].reverse().find(wall=>obstacleContains(wall,point,true));
  const spawnAt = (point:Point,pixel:number) => Math.hypot(point.x-spawn.x,point.y-spawn.y) <
    Math.max(12*pixel,gameMode==='tracer' ? 0 : .22);
  const botAt = (point:Point,pixel:number) => [...(draft.bots ?? [])].reverse()
    .find(bot=>Math.hypot(point.x-bot.x,point.y-bot.y)<=Math.max(.14,12*pixel));
  const objectAt = (point:Point,pixel:number):MapObject|undefined => {
    if (spawnAt(point,pixel)) return spawnObject;
    const bot = botAt(point,pixel);
    if (bot) return {kind:'bot',value:bot};
    const hotspot = hotspotAt(draft,point,pixel)?.spot;
    if (hotspot) return {kind:'hotspot',value:hotspot};
    if (gameMode==='navigation' && goal && containsPoint(goal,point)) return {kind:'goal',value:goal};
    const wall = wallAt(point);
    return wall && {kind:'wall',value:wall};
  };
  const openComponentMenu = (point:Point, worldPerPixel:number, client:Point, secondary:boolean) => {
    if (secondary) setArenaSelected(false);
    const hit = objectAt(point,worldPerPixel);
    if (groupObjects.length && !secondary) return;
    if (secondary && hit && groupKeys.includes(objectKey(hit))) {
      setComponentMenu({kind:'copy',item:{kind:'group',data:copyableGroup},client});
      return;
    }
    if (hit?.kind==='bot') {
      if (secondary) {
        selectObjects([hit]);
        setComponentMenu({kind:'copy',item:{kind:'group',data:[hit]},client});
      } else setComponentMenu(null);
      return;
    }
    if (hit?.kind==='spawn') {
      setComponentMenu(null);
      return;
    }
    if (gameMode==='navigation' && goal && (containsPoint(goal,point) || wallHandleAt(goal,point,worldPerPixel))) {
      if (secondary) {
        selectObjects([{kind:'goal',value:goal}]);
        setComponentMenu({kind:'copy',item:{kind:'group',data:[{kind:'goal',value:goal}]},client});
      } else setComponentMenu(null);
      return;
    }
    setGroupKeys([]);
    setGoalSelected(false);
    setSpawnSelected(false);
    setBotId(null);
    const hotspotHit = hotspotAt(draft,point,worldPerPixel);
    if (hotspotHit) {
      const {id,radius,start,warning,active,repeat} = hotspotHit.spot;
      setSel(null);
      tools.selectHotspot(id);
      setComponentMenu({kind:'copy',item:{kind:'hotspot',data:{radius,start,warning,active,repeat}},client});
      return;
    }
    const wall = selected && wallHandleAt(selected,point,worldPerPixel) ? selected : wallAt(point);
    if (wall) {
      setSel(wall.id);
      tools.selectHotspot('');
      const {id:_,x:__,y:___,...data} = wall;
      setComponentMenu({kind:'copy',item:{kind:'wall',data},client});
    } else if (canPaste && isEmptyPastePoint(draft,point,worldPerPixel)) {
      setSel(null);
      tools.selectHotspot('');
      setComponentMenu({kind:'paste',point,client});
    } else {
      if (!secondary && containsPoint({x:0,y:0,...draft.arena},point)) setArenaSelected(true);
      setComponentMenu(null);
    }
  };
  const copyComponent = () => {
    if (componentMenu?.kind!=='copy') return;
    setCopiedItem(componentMenu.item);
    setComponentMenu(null);
  };
  const pasteComponent = () => {
    const id = crypto.randomUUID();
    if (groupPlacement) {
      const copies:MapObject[] = groupPlacement.map(object=>object.kind==='goal' ? object
        : {...object,value:{...object.value,id:crypto.randomUUID()}} as MapObject);
      change(room=>{
        for (const object of copies) {
          if (object.kind==='wall') room.obstacles.push(object.value);
          else if (object.kind==='hotspot') (room.hotspots ??= []).push(object.value);
          else if (object.kind==='goal') room.goal = object.value;
          else if (object.kind==='bot') (room.bots ??= []).push(object.value);
        }
      });
      selectObjects(copies);
    } else if (wallPlacement) {
      change(room=>{room.obstacles.push({...wallPlacement,id})});
      setSel(id);
    } else if (hotspotPlacement) {
      change(room=>{(room.hotspots ??= []).push({...hotspotPlacement,id})});
      tools.selectHotspot(id);
    }
    setComponentMenu(null);
  };
  useEffect(()=>{
    if (!componentMenu) return;
    componentMenuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll:true});
    const closeOutside = (event:Event) => {
      if (event.target instanceof Node && !componentMenuRef.current?.contains(event.target)) setComponentMenu(null);
    };
    const escape = (event:KeyboardEvent) => {
      if (event.key==='Escape') setComponentMenu(null);
    };
    window.addEventListener('pointerdown',closeOutside,true);
    window.addEventListener('wheel',closeOutside,true);
    window.addEventListener('keydown',escape);
    return ()=>{
      window.removeEventListener('pointerdown',closeOutside,true);
      window.removeEventListener('wheel',closeOutside,true);
      window.removeEventListener('keydown',escape);
    };
  },[componentMenu]);
  const unappliedJSON = mode==='json' && json!==draftJSON;
  const hasUnsavedChanges = unappliedJSON || draftJSON!==roomJSON(stored.definition);
  useEffect(()=>{
    if (!hasUnsavedChanges) return;
    const confirmUnload = (event:BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload',confirmUnload);
    return ()=>window.removeEventListener('beforeunload',confirmUnload);
  },[hasUnsavedChanges]);

  const beginJSON = () => {
    if (mode==='json') return;
    tools.reset();
    setArenaSelected(false);
    setSpawnSelected(false);
    setGroupKeys([]);
    setComponentMenu(null);
    setJson(null);
    setBotId(null);
    setPlacementPicker(null);
    setMode('json');
    setError('');
  };
  const beginVisual = () => {
    if (unappliedJSON && !window.confirm('Discard unapplied JSON edits?')) return;
    setMode('visual');
    setError('');
  };
  const [pendingMode,setPendingMode] = useState<{mode:GameMode; definition?:RoomDefinition}|null>(null);
  const applyDefinition = (definition:RoomDefinition) => {
    tools.reset();
    drag.current = null;
    setArenaSelected(false);
    setSpawnSelected(false);
    setArenaResize(null);
    setGroupKeys([]);
    setHistory(previous=>recordDraft(previous,definition));
    setJson(null);
    setMode('visual');
    setError('');
  };
  const applyJSON = () => {
    try {
      const definition = validateRoom(JSON.parse(json));
      const targetMode = modeFor(definition);
      if (targetMode !== gameMode) setPendingMode({mode:targetMode,definition});
      else applyDefinition(definition);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const confirmModeChange = () => {
    if (!pendingMode) return;
    setBotId(null);
    setPlacementPicker(null);
    setComponentMenu(null);
    setGoalSelected(false);
    setSpawnSelected(false);
    setGroupKeys([]);
    if (pendingMode.definition) applyDefinition(pendingMode.definition);
    else {
      tools.reset();
      drag.current = null;
      change(room=>switchRoomMode(room,pendingMode.mode));
      setError('');
    }
    setPendingMode(null);
  };
  const onSelectionBox = (box:Rect|null,commit:boolean) => {
    setMarquee(commit ? null : box);
    if (box) setComponentMenu(null);
    if (box && commit) selectObjects(objectsInBox(objects,box));
  };
  const onPointer = (point:Point,kind:'down'|'move'|'up',worldPerPixel:number,shiftKey:boolean,viewport:Rect,altKey:boolean) => {
    const canvasPoint = {x:point.x-viewport.x,y:point.y-viewport.y};
    const arenaEdge = arenaSelected && wallHandleAt({x:0,y:0,...draft.arena},point,worldPerPixel);
    const wallEdge = selected && wallHandleAt(selected,point,worldPerPixel);
    const goalEdge = goal && wallHandleAt(goal,point,worldPerPixel);
    const hotspotEdge = !tools.active && hotspotAt(draft,point,worldPerPixel)?.resize;
    const border = onArenaBorder(draft.arena,point,worldPerPixel);
    const widget = rotationBounds && rotationWidget(rotationBounds,viewport,worldPerPixel);
    const onRotate = widget && Math.hypot(point.x-widget.handle.x,point.y-widget.handle.y)<=12*worldPerPixel;
    // Match the paint order from the topmost widget to the bottommost.
    const widgetCursor = onRotate ? 'grab'
      : arenaEdge ? wallResizeCursor(arenaEdge)
      : wallEdge ? wallResizeCursor(wallEdge,selected?.rotation)
      : goalEdge ? wallResizeCursor(goalEdge)
      : hotspotEdge ? 'nwse-resize' : undefined;
    if (kind==='down') {
      gesture.current = Symbol();
      if (widgetCursor) setComponentMenu(null);
      if (onRotate && widget) {
        const initialAngle = rotationObjects.length===1 ? selected?.rotation ?? 0 : 0;
        drag.current = {kind:'rotate',start:point,original:rotationObjects,widget,initialAngle};
        setRotationDrag({...widget,active:true});
        return 'grabbing';
      }
      if (arenaEdge) {
        drag.current = {kind:'arena-edge',edge:arenaEdge,start:canvasPoint,original:draft};
        setArenaResize({edge:arenaEdge,arena:draft.arena});
        return widgetCursor;
      }
      if (wallEdge && selected) {
        drag.current = {kind:'wall-edge',edge:wallEdge,start:point,original:selected};
        return widgetCursor;
      }
      if (goalEdge && goal) {
        selectObjects(gameMode==='navigation' ? [{kind:'goal',value:goal}] : []);
        drag.current = {kind:'goal-edge',edge:goalEdge,start:point,original:goal};
        return widgetCursor;
      }
      if (hotspotEdge) {
        setBotId(null);
        setGroupKeys([]);
        setGoalSelected(false);
        setSpawnSelected(false);
        setArenaSelected(false);
        setSel(null);
        return tools.pointer(point,kind,worldPerPixel,gesture.current);
      }
      if (shiftKey) {
        const hit = objectAt(point,worldPerPixel);
        if (hit) {
          const key = objectKey(hit);
          selectObjects(selection.some(object=>objectKey(object)===key)
            ? selection.filter(object=>objectKey(object)!==key) : [...selection,hit]);
        }
        return 'default';
      }
      const hit = groupKeys.length && objectAt(point,worldPerPixel);
      if (!tools.active && hit && groupObjects.length>1 && groupKeys.includes(objectKey(hit))) {
        drag.current = {kind:'group-move',start:point,original:groupObjects};
        return 'move';
      }
      if (groupKeys.length) setGroupKeys([]);
      setBotId(null);
      setGoalSelected(false);
      setSpawnSelected(false);
      if (!tools.active && spawnAt(point,worldPerPixel)) {
        selectObjects([spawnObject]);
        drag.current = traceStart && tracePoints
          ? {kind:'trace-start',start:point,original:traceStart,points:tracePoints}
          : {kind:'spawn',start:point,original:draft.spawn};
        return 'move';
      }
      const bot = !tools.active && botAt(point,worldPerPixel);
      if (bot) {
        const object = {kind:'bot',value:bot} as const;
        selectObjects([object]);
        drag.current = {kind:'group-move',start:point,original:[object]};
        return 'move';
      }
    }
    const group = gesture.current;
    if (kind==='up') gesture.current = undefined;
    if (drag.current?.kind==='rotate') {
      const active = drag.current;
      const {pivot,handle} = active.widget;
      if (kind==='up') {
        drag.current = null;
        setRotationDrag(null);
      } else if ((active.attempted!==undefined || Math.hypot(point.x-active.start.x,point.y-active.start.y)>=4*worldPerPixel) &&
          Math.hypot(point.x-pivot.x,point.y-pivot.y)>8*worldPerPixel) {
        const degrees = snappedRotation(pivot,active.start,point,active.initialAngle);
        if (degrees!==active.attempted) {
          active.attempted = degrees;
          const rotated = rotateObjects(draft,active.original,pivot,degrees);
          setRotationDrag({pivot,handle:rotateAround(pivot,handle,degrees),active:true,blocked:!rotated});
          if (rotated) change(room=>updateObjects(room,rotated),group);
        }
      }
      return 'grabbing';
    }
    if (drag.current?.kind==='group-move') {
      const {start,original} = drag.current;
      if (kind==='up') drag.current = null;
      else if (kind==='move') change(room=>{
        const moved = translateObjects(original,{x:point.x-start.x,y:point.y-start.y},room.arena);
        if (objectsClearSpawn(room,moved)) updateObjects(room,moved);
      },group);
      return 'move';
    }
    if (drag.current?.kind==='arena-edge') {
      const {edge,start,original} = drag.current;
      if (kind==='up') {
        drag.current = null;
        setArenaResize(null);
      } else if (kind==='move') {
        const resized = resizeArena(original,edge,{x:canvasPoint.x-start.x,y:canvasPoint.y-start.y});
        setHistory(previous=>recordDraft(previous,resized,group));
      }
      return wallResizeCursor(edge);
    }
    if (kind==='move' && !drag.current && !tools.isDragging() && widgetCursor) return widgetCursor;
    const toolCursor = drag.current ? undefined : tools.pointer(point,kind,worldPerPixel,group);
    if (toolCursor !== undefined) {
      if (kind==='down') {
        setSel(null);
        setArenaSelected(false);
      }
      return toolCursor;
    }

    if (kind === 'up') {
      drag.current = null;
      return;
    }

    const onSpawn = spawnAt(point,worldPerPixel);
    if (kind === 'down') {
      setArenaSelected(false);
      tools.selectHotspot('');
      const start = point;
      if (goal && containsPoint(goal,point)) {
        setGoalSelected(gameMode==='navigation');
        drag.current = {kind:'goal-move',start,original:goal};
        setSel(null);
        return 'move';
      }
      const wall = wallAt(point);
      if (wall) {
        setSel(wall.id);
        const corner = !wall.rotation && !wall.kind && nearBottomRight(wall,point,worldPerPixel);
        drag.current = {kind:corner ? 'wall-corner' : 'wall-move', start, original:{...wall}};
        return corner ? 'nwse-resize' : 'move';
      }
      setSel(null);
      if (border) {
        setArenaSelected(true);
        setComponentMenu(null);
        return 'crosshair';
      }
      return 'grab';
    }

    const active = drag.current;
    if (!active) {
      if (onSpawn || botAt(point,worldPerPixel)) return 'move';
      return border ? 'pointer' : undefined;
    }
    const {start, original} = active;
    const delta = {x: point.x - start.x, y: point.y - start.y};
    change(room => {
      switch (active.kind) {
        case 'wall-edge': {
          const wall = room.obstacles.find(wall => wall.id === active.original.id);
          if (wall) Object.assign(wall, resizeObstacle(active.original, active.edge, delta, room.arena));
          break;
        }
        case 'wall-move':
        case 'wall-corner': {
          const wall = room.obstacles.find(wall => wall.id === active.original.id);
          if (!wall) break;
          const next = {...active.original};
          if (active.kind === 'wall-move') {
            next.x += delta.x;
            next.y += delta.y;
          } else {
            next.width = Math.max(.1,Math.min(room.arena.width-next.x,next.width+delta.x));
            next.height = Math.max(.1,Math.min(room.arena.height-next.y,next.height+delta.y));
          }
          const fitted = fitObstacle(next,room.arena);
          if (!fitted) break;
          if (altKey && active.kind==='wall-move' && fitted.kind==='snake-segment') {
            const snapped = snapSnakeCorner(fitted,room.obstacles,Math.min(8*worldPerPixel,.25));
            const bounds = obstacleBounds(snapped);
            if (bounds.x>=-obstacleEpsilon && bounds.y>=-obstacleEpsilon &&
                bounds.x+bounds.width<=room.arena.width+obstacleEpsilon && bounds.y+bounds.height<=room.arena.height+obstacleEpsilon &&
                objectsClearSpawn(room,[{kind:'wall',value:snapped}]) &&
                !room.food?.some(point=>obstacleContains(snapped,point))) {
              Object.assign(wall,snapped);
              break;
            }
          }
          Object.assign(wall,fitted);
          break;
        }
        case 'goal-edge':
          room.goal = resizeWallEdge(active.original,active.edge,delta,room.arena);
          break;
        case 'goal-move':
          room.goal = {...active.original,
            x:Math.max(0,Math.min(room.arena.width-active.original.width,original.x+delta.x)),
            y:Math.max(0,Math.min(room.arena.height-active.original.height,original.y+delta.y)),
          };
          break;
        case 'trace-start': {
          const points = moveTraceStart(active.points,{x:original.x+delta.x,y:original.y+delta.y},room);
          if (points!==active.points) room.trace = points;
          break;
        }
        case 'spawn': {
          const target = {x:original.x+delta.x,y:original.y+delta.y};
          Object.assign(room.spawn,gameMode==='tracer' ? pointInArena(target,room.arena) : target);
          break;
        }
      }
    },group);
    if (active.kind === 'wall-edge') return wallResizeCursor(active.edge,active.original.rotation);
    if (active.kind === 'goal-edge') return wallResizeCursor(active.edge);
    return active.kind === 'wall-corner' ? 'nwse-resize' : 'move';
  };
  const editBot = (values:Partial<BotDefinition>) => {
    if (!selectedBot) return false;
    const object = {kind:'bot',value:{...selectedBot,...values}} as const;
    if (!objectsClearSpawn(draft,[object])) {
      setError('Choose a clear location inside the arena for the bot.');
      return false;
    }
    change(room=>updateObjects(room,[object]));
    setError('');
    return true;
  };
  const deleteBot = () => {
    if (!selectedBot) return;
    change(room=>removeObjects(room,new Set([`bot:${selectedBot.id}`])));
    selectObjects([]);
  };
  const deleteWall = () => {
    if (!selected) return false;
    change(room=>{room.obstacles=room.obstacles.filter(wall=>wall.id!==selected.id)});
    setSel(null);
    setComponentMenu(null);
    return true;
  };
  const removeGoal = () => {
    change(room=>{room.goal=null});
    setGoalSelected(false);
  };
  const deleteSelection = () => {
    change(room=>removeObjects(room,new Set(groupKeys)));
    selectObjects([]);
    setComponentMenu(null);
  };
  const moveSelection = (axis:'x'|'y',value:number) => {
    const bounds = selectionBounds(groupObjects);
    const delta = axis==='x' ? {x:value-bounds.x,y:0} : {x:0,y:value-bounds.y};
    const updated = translateObjects(groupObjects,delta,draft.arena);
    if (updated.every((object,i)=>object.value.x===groupObjects[i].value.x && object.value.y===groupObjects[i].value.y)) return false;
    if (!objectsClearSpawn(draft,updated)) {
      setError('That move would overlap the spawn point.');
      return false;
    }
    change(room=>updateObjects(room,updated));
    setError('');
    return true;
  };
  const editSelection = (key:ObjectField,value:ObjectFieldValue) => {
    const updated = groupObjects.map(object=>editObjectField(object,key,value,draft.arena)).filter(object=>object!==null);
    if (updated.length!==groupObjects.length || (!isObjectColorField(key) && !objectsClearSpawn(draft,updated))) {
      setError('That value would put an object outside the arena or over the spawn point.');
      return false;
    }
    change(room=>updateObjects(room,updated));
    setError('');
    return true;
  };
  useEffect(()=>{
    if (mode!=='visual' || pendingMode) return;
    const onKey = (event:KeyboardEvent) => {
      if ((event.key!=='Backspace' && event.key!=='Delete' && event.key!=='Escape') || event.repeat || event.defaultPrevented ||
          event.metaKey || event.ctrlKey || event.altKey || editorRef.current?.closest('[hidden]')) return;
      if (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable],dialog')) return;
      if (event.key==='Escape') {
        if (!groupKeys.length && !arenaSelected && !spawnSelected && !selectedBot && !placementPicker) return;
        selectObjects([]);
      } else if (groupObjects.length) {
        deleteSelection();
      } else if (selectedBot) {
        deleteBot();
      } else if (goalSelected && gameMode==='navigation' && goal) {
        removeGoal();
      } else if (!tools.removeHotspot() && !deleteWall() && !tools.removeDrawingVertex()) {
        return;
      }
      event.preventDefault();
      setComponentMenu(null);
    };
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  });

  const save = () => {
    if (unappliedJSON) {
      setError('Apply the JSON edits to the draft before saving.');
      return;
    }
    if (gameMode==='tracer' && (draft.trace?.length ?? 0)<2) {
      setError('Add a target trace before saving. Use Draw trace or Play to Create Trace.');
      return;
    }
    try { onSave(validateRoom(draft)); }
    catch (error) { setError((error as Error).message); }
  };
  const canUndo = history.past.length>0 && !unappliedJSON;
  const undo = () => {
    if (!canUndo) return;
    tools.reset();
    drag.current = null;
    gesture.current = undefined;
    setBotId(null);
    setPlacementPicker(null);
    setRotationDrag(null);
    setArenaResize(null);
    setSel(null);
    setGroupKeys([]);
    setGoalSelected(false);
    setSpawnSelected(false);
    setComponentMenu(null);
    setError('');
    setJson(null);
    setHistory(undoDraft);
  };
  const cancel = () => {
    if (hasUnsavedChanges && !window.confirm('Discard unsaved map edits?')) return;
    onCancel();
  };
  return <div className="screen editor" ref={editorRef} onPointerDownCapture={event=>{
    const focused = document.activeElement;
    if (focused instanceof HTMLInputElement && focused.hasAttribute('data-commit-number') &&
        event.currentTarget.contains(focused) && event.target!==focused) {
      // Canvas selection changes on pointerdown, before the browser's normal blur.
      flushSync(()=>focused.blur());
    }
  }}>
    <header className="editor-toolbar">
      <h1 className="editor-title">
        {nameEdit===null ? <button type="button" className="rename-map"
          disabled={unappliedJSON} aria-label={`Rename map: ${draft.name}`} onClick={()=>setNameEdit(draft.name)}>
          <span>{draft.name}</span><span aria-hidden="true">✎</span>
        </button> : <input aria-label="Map name" autoFocus maxLength={80} value={nameEdit}
          onFocus={event=>event.currentTarget.select()}
          onChange={event=>setNameEdit(event.currentTarget.value)}
          onBlur={()=>{
            const name = nameEdit.trim();
            if (name && name!==draft.name) change(room=>{room.name=name});
            setNameEdit(null);
          }}
          onKeyDown={event=>{
            if (event.key==='Escape') {
              event.preventDefault();
              setNameEdit(null);
            }
            if (event.key==='Enter') event.currentTarget.blur();
          }}/>}
      </h1>
      <MapDescriptionButton name={draft.name} editing disabled={unappliedJSON} onOpen={()=>setShowDescription(true)}/>
      <label className="editor-toolbar-field">Gamemode<select value={gameMode} disabled={unappliedJSON} onChange={event=>{
        const selectedMode = event.currentTarget.value as GameMode;
        if (selectedMode!==gameMode) setPendingMode({mode:selectedMode});
      }}>{gameModes.map(value=><option key={value} value={value}>{gameModeNames[value]}</option>)}</select></label>
      {gameMode==='tracer' && <label className="editor-toolbar-field">Difficulty
        <select value={draft.traceDifficulty ?? defaultTraceDifficulty} disabled={unappliedJSON} onChange={event=>{
          const difficulty = event.currentTarget.value as TraceDifficulty;
          change(room=>{room.traceDifficulty=difficulty});
        }}>{traceDifficulties.map(difficulty=><option key={difficulty} value={difficulty}>
          {difficulty[0].toUpperCase()+difficulty.slice(1)}
        </option>)}</select>
      </label>}
      <div className="actions">
        <button type="button" disabled={unappliedJSON} onClick={()=>setShowPlayerSettings(true)}>Player settings</button>
        <button type="button" onClick={undo} disabled={!canUndo}
          title={unappliedJSON ? 'Apply or discard the JSON edits first.' : undefined}>Undo</button>
        {button('Cancel',cancel)}
        {button('Save map',save,'primary')}
      </div>
    </header>
    {error && <p className="error editor-error" role="alert">{error}</p>}
    {liveFreestyle && <p className="note editor-note">Your Freestyle session is still running. Arena layout changes take effect the next time you open the map.</p>}
    {stored.local.personalBest && !sameCourse(stored.definition,draft) &&
      <p className="note editor-note">Saving this course change resets its personal best.</p>}
    <div className="editor-main">
      <section className="map-panel">
        <CanvasView room={draft} colors={colors} displayMode={displayMode} selected={sel} allowNavigation
          editorOverlay={{...tools.overlay,pastePreview,goalSelected,arenaSelected,arenaResize,
            spawnSelected:spawnSelected || groupKeys.includes('spawn'),
            botIds:selection.filter(object=>object.kind==='bot').map(({value})=>value.id),
            groupOutlines:copyableGroup.filter(object=>object.kind!=='bot').map(objectOutline),selectionBox:marquee,rotationBounds,rotationDrag}}
          onPointer={mode==='visual' ? onPointer : undefined}
          onMapClick={mode==='visual' ? openComponentMenu : undefined}
          onSelectionBox={mode==='visual' ? onSelectionBox : undefined}/>
        <div className="map-caption">
          <span aria-live="polite">{mode==='visual' && copiedItem && canPaste ?
            `Copied ${componentName(copiedItem)}. Click empty space to place a copy.` :
            'Scroll to zoom · drag empty space to pan · Shift-click or right-drag to select'}</span>
        </div>
      </section>
      {mode==='visual' && componentMenu && <div className="component-menu" ref={componentMenuRef} role="group" aria-label="Map component actions"
        style={{left:`clamp(4px, ${componentMenu.client.x+5}px, calc(100vw - 132px))`,
          top:`clamp(4px, ${componentMenu.client.y+5}px, calc(100vh - 50px))`}}>
        {componentMenu.kind==='copy' ? button(`Copy ${componentName(componentMenu.item)}`,copyComponent) :
          <button type="button" disabled={!pastePreview} onClick={pasteComponent}
            title={pastePreview ? undefined : 'The copied objects cannot be placed here. A map can contain only one goal.'}>
            Paste {copiedItem && componentName(copiedItem)}
          </button>}
      </div>}
      <aside className="inspector">
        <div className="tabs">{button('Visual',beginVisual,mode==='visual'?'active':'')}{button('JSON',beginJSON,mode==='json'?'active':'')}</div>
        {mode==='json' ? <>
          <textarea className="jsonbox" aria-label="Map JSON" value={json}
            onChange={event=>setJson(event.currentTarget.value===draftJSON ? null : event.currentTarget.value)} spellCheck={false}/>
          {button('Apply JSON to draft',applyJSON,'primary')}
        </> : groupObjects.length>1 ?
          <SelectionInspector key={groupKeys.join('|')} objects={groupObjects}
            onMove={moveSelection} onField={editSelection} onDelete={deleteSelection}
            onCopy={()=>{setCopiedItem({kind:'group',data:copyableGroup});setComponentMenu(null)}}/>
        : <>
          <section className="inspector-section" aria-labelledby="arena-settings-title">
            <h3 id="arena-settings-title">Arena</h3>
            <div className="field-grid">{(['width','height'] as const).map(k=><label key={k}>{k==='width' ? 'Width' : 'Height'}
              <input type="number" step="any" value={draft.arena[k]} onChange={e=>setNum('arena',k,Number(e.target.value))}/>
            </label>)}</div>
          </section>
          <section className="inspector-section" aria-labelledby="player-spawn-title">
            <h3 id="player-spawn-title">Player spawn</h3>
            {traceStart && tracePoints ? <>
              <p className="note">Drag the spawn marker or enter its coordinates. The first trace segment sets the heading.</p>
              <div className="field-grid">{(['x','y'] as const).map(axis=><label key={axis}>Spawn {axis}
                <input type="number" step="any" value={traceStart[axis]} onChange={event=>{
                  const value = event.currentTarget.valueAsNumber;
                  if (Number.isFinite(value)) change(room=>{
                    if (room.trace?.length) room.trace = moveTraceStart(room.trace,{...room.trace[0],[axis]:value},room);
                  });
                }}/>
              </label>)}</div>
              {tracePoints.length>=2 && <p className="note">Direction {directionBetween(tracePoints[0],tracePoints[1])}</p>}
              <details className="inspector-subgroup">
                <summary>Recording spawn</summary>
                <SpawnFields value={draft.spawn} onChange={settings=>change(room=>{Object.assign(room.spawn,settings)})}/>
              </details>
            </> : <>
              {gameMode==='tracer' && <p className="note">The recording starts here. Once a target trace exists, its first point becomes the play spawn.</p>}
              <SpawnFields value={draft.spawn} onChange={settings=>change(room=>{Object.assign(room.spawn,settings)})}/>
            </>}
          </section>
          {tools.controls && <section className="inspector-section" aria-labelledby="mode-tools-title">
            <h3 id="mode-tools-title">{gameMode==='tracer' ? 'Target trace' : 'Hotspots'}</h3>
            {tools.controls}
            {gameMode==='tracer' && <div className="inspector-action">
              {button('Play to Create Trace',()=>{
                tools.reset();
                setComponentMenu(null);
                onRecordTrace(draft,points=>change(room=>{room.trace=points}));
              })}
            </div>}
          </section>}
          {(gameMode==='navigation' || gameMode==='tracer') && <section className="inspector-section" aria-labelledby="goal-settings-title">
            <h3 id="goal-settings-title">{gameMode==='tracer' ? 'End box' : 'Goal'}</h3>
            {goal ? <>
              <RectFields value={goal} onChange={(k,n)=>change(r=>{r.goal={...goal,[k]:n}})}/>
              {gameMode==='navigation' && <button type="button" onClick={removeGoal}
                aria-keyshortcuts={goalSelected ? 'Backspace' : undefined}>
                Remove goal{goalSelected && <> <em>(Backspace)</em></>}
              </button>}
              {gameMode==='tracer' && draft.goal && button('Follow trace end',()=>change(r=>{r.goal=null}))}
            </> : gameMode==='navigation' && button('Add goal',()=>change(r=>{
              r.goal=defaultNavigationGoal(r.arena);
            }))}
          </section>}
          <section className="inspector-section" aria-labelledby="bot-settings-title">
            <h3 id="bot-settings-title">Bots</h3>
            {placementPicker==='bot' ? <div className="placement-picker" role="group" aria-label="Bot types">
              {(Object.keys(botTypeNames) as BotType[]).map((type,index)=>
                <button key={type} type="button" className="placement-option" autoFocus={index===0}
                  onClick={()=>createObject(type)}>{botTypeNames[type]}</button>)}
              {button('Cancel',()=>setPlacementPicker(null))}
            </div> : <button type="button" className="side-brackets" disabled={(draft.bots?.length ?? 0)>=maxBots}
              onClick={()=>setPlacementPicker('bot')}>Place Bot</button>}
            {Boolean(draft.bots?.length) && <label>Bot
              <select value={selectedBot?.id ?? ''} onChange={event=>{
                const bot = draft.bots?.find(bot=>bot.id===event.currentTarget.value);
                selectObjects(bot ? [{kind:'bot',value:bot}] : []);
              }}>
                <option value="">Select a bot</option>
                {draft.bots?.map((bot,index)=><option key={bot.id} value={bot.id}>Bot {index+1}</option>)}
              </select>
            </label>}
            {selectedBot && <div className="selected" key={selectedBot.id}>
              <h4 ref={newObjectHeading} tabIndex={-1}>{botTypeNames[selectedBot.type]} Bot</h4>
              <fieldset className="inspector-subgroup">
                <legend>Spawn settings</legend>
                <div className="field-grid">
                  <CommitNumberField label="Bot spawn X" value={selectedBot.x} onCommit={x=>editBot({x})}/>
                  <CommitNumberField label="Bot spawn Y" value={selectedBot.y} onCommit={y=>editBot({y})}/>
                </div>
                <label>Starting direction
                  <select value={selectedBot.direction} onChange={event=>editBot({direction:event.currentTarget.value as Direction})}>
                    {directions.map(direction=><option key={direction}>{direction}</option>)}
                  </select>
                </label>
                <label>Spawn mode
                  <select value={selectedBot.spawnMode} onChange={event=>editBot({spawnMode:event.currentTarget.value as BotDefinition['spawnMode']})}>
                    <option value="fixed">Fixed</option><option value="random">Random</option>
                  </select>
                </label>
              </fieldset>
              <div className="field-grid">
                <CommitNumberField label="Respawn delay (s)" value={selectedBot.respawnDelay} onCommit={respawnDelay=>{
                  if (respawnDelay<0) {setError('Respawn delay must be nonnegative seconds.');return false}
                  return editBot({respawnDelay});
                }}/>
                <CommitNumberField label="Bot starting score" value={selectedBot.startingScore} onCommit={startingScore=>{
                  try {return editBot({startingScore:validateStartingScore(startingScore)})}
                  catch (error) {setError((error as Error).message);return false}
                }}/>
              </div>
              <div className="inspector-footer">{button('Delete bot',deleteBot,'inspector-delete','Backspace')}</div>
            </div>}
          </section>
          <section className="inspector-section" aria-labelledby="obstacle-settings-title">
            <h3 id="obstacle-settings-title">Obstacles</h3>
            {placementPicker==='obstacle' ? <div className="placement-picker" role="group" aria-label="Obstacle types">
              <button type="button" className="placement-option" autoFocus onClick={()=>createObject('wall')}>Add Wall</button>
              <button type="button" className="placement-option" disabled={draft.arena.height<minSnakeThickness}
                onClick={()=>createObject('snake-segment')}>Add Snake Segment</button>
              {button('Cancel',()=>setPlacementPicker(null))}
            </div> : <button type="button" className="side-brackets" disabled={draft.obstacles.length>=500}
              onClick={()=>setPlacementPicker('obstacle')}>Place Obstacle</button>}
            {selected&&<div className="selected">
              <h4 ref={newObjectHeading} tabIndex={-1}>{selectedIsSegment ? 'Selected snake segment' : 'Selected wall'}</h4>
              <RectFields value={selected} snakeSegment={selectedIsSegment} onChange={(k,n)=>{
                if (selectedIsSegment && k==='height') editSelectedWall(wall=>{
                  const height = Math.max(minSnakeThickness,Math.min(maxSnakeThickness,n));
                  return {...wall,height,y:wall.y+(wall.height-height)/2};
                });
                else setNum('obstacle',k,n);
              }}/>
              <label className="check"><input type="checkbox" checked={selected.boostable} onChange={e=>change(r=>{r.obstacles.find(o=>o.id===sel)!.boostable=e.target.checked})}/>
                {selectedIsSegment ? 'Boostable centerline' : 'Boostable edges'}</label>
              <fieldset className="inspector-subgroup">
                <legend>Appearance</legend>
                <ObjectColors objects={[{kind:'wall',value:selected}]}
                  onChange={(key,value)=>change(room=>{
                    const wall = room.obstacles.find(obstacle=>obstacle.id===selected.id);
                    if (wall) wall[key] = value;
                  })}/>
              </fieldset>
              <div className="inspector-footer">
                <button type="button" className="inspector-delete" aria-keyshortcuts="Backspace" onClick={deleteWall}>
                  Delete {selectedIsSegment ? 'snake segment' : 'wall'} <em>(Backspace)</em>
                </button>
              </div>
            </div>}
          </section>
        </>}
      </aside>
    </div>
    {pendingMode && <ModeChangeDialog draft={draft} next={pendingMode.mode}
      onCancel={()=>setPendingMode(null)} onConfirm={confirmModeChange}/>}
    {showDescription && <MapDescriptionDialog name={draft.name} description={draft.description}
      onClose={()=>setShowDescription(false)} onSave={description=>{
        change(room=>{
          if (description) room.description = description;
          else delete room.description;
        });
        setShowDescription(false);
      }}/>}
    {showPlayerSettings && <PlayerSettingsDialog definition={draft} onClose={()=>setShowPlayerSettings(false)}
      onSave={settings=>{
        change(room=>{Object.assign(room,settings)});
        setShowPlayerSettings(false);
      }}/>}
  </div>;
}
function SpawnFields({value,onChange}:{
  value:RoomDefinition['spawn'];
  onChange:(update:Partial<RoomDefinition['spawn']>)=>void;
}){
  return <>
    <div className="field-grid">{(['x','y'] as const).map(axis=><label key={axis}>{axis}
      <input type="number" step="any" value={value[axis]}
        onChange={event=>onChange({[axis]:Number(event.currentTarget.value)})}/>
    </label>)}</div>
    <label>Direction<select value={value.direction}
      onChange={event=>onChange({direction:event.currentTarget.value as Direction})}>
      {directions.map(direction=><option key={direction}>{direction}</option>)}
    </select></label>
  </>;
}
function RectFields({value,onChange,snakeSegment=false}:{value:Rect;onChange:(k:keyof Rect,n:number)=>void;snakeSegment?:boolean}) {
  const labels = snakeSegment ? {x:'x',y:'y',width:'Length',height:'Thickness'} : {x:'x',y:'y',width:'width',height:'height'};
  return <div className="field-grid">{(['x','y','width','height'] as const).map(k=>{
    const thickness = snakeSegment && k==='height';
    return <label key={k}>{labels[k]}{thickness && <> ({value.height.toFixed(3)} units)</>}
      <input type={thickness ? 'range' : 'number'} step={thickness ? .001 : 'any'}
      min={thickness ? minSnakeThickness : undefined} max={thickness ? maxSnakeThickness : undefined}
      value={value[k]} onChange={e=>onChange(k,Number(e.target.value))}/></label>;
  })}</div>;
}
const turnSampleLimit = 20;
type FrameDiagnostics = {fps:number|null; turnDelaysMs:number[]};

function Diagnostics({run,metrics,open,onClose}:{
  run:SimulationState;
  metrics:FrameDiagnostics;
  open:boolean;
  onClose:()=>void;
}){
  const surface = open ? run.activeBoost ?? findBoostSurface(run, Infinity) : null;
  const surfaceBoost = !run.result && run.time > 0 && run.activeBoost !== null;
  const foodBoost = !run.result && run.bodyState.pendingFoodLength > 0;
  const boost = run.manualBoost && !run.result ? 'Manual (Shift)' : surfaceBoost ? (foodBoost ? 'Surface + eating' : 'Surface') : foodBoost ? 'Eating' : 'Off';
  const delays = metrics.turnDelaysMs;
  const count = delays.length;
  const formatDelay = (delay?:number) => delay === undefined ? '—' : `${delay.toFixed(1)} ms`;
  const average = count ? delays.reduce((sum,delay)=>sum+delay,0) / count : undefined;
  return <section className="game-diagnostics" id="game-diagnostics" aria-labelledby="diagnostics-title" hidden={!open}>
    <div className="diagnostics-heading">
      <h2 id="diagnostics-title">Diagnostics</h2>
      {button('Close',onClose,'','I')}
    </div>
    <dl>
      <dt>Speed</dt><dd>{run.speed.toFixed(2)} world units/s</dd>
      {run.rubbing && <>
        <dt>Rubbing charge</dt><dd>{run.rubbing.charge.toFixed(3)}</dd>
      </>}
      <dt>Boosting</dt><dd>{boost}</dd>
      <dt>Eligible surface distance</dt><dd>{surface ? `${surface.distance.toFixed(3)} world units` : '—'}</dd>
      <dt>FPS</dt><dd>{metrics.fps === null ? '—' : Math.round(metrics.fps)}</dd>
      <dt title="From the browser key event to the first canvas draw showing the turn.">Keypress to turn</dt>
      <dd>{formatDelay(delays.at(-1))}</dd>
      <dt>Average ({count}/{turnSampleLimit} turns)</dt><dd>{formatDelay(average)}</dd>
      <dt>Min / max</dt><dd>{count ? `${formatDelay(Math.min(...delays))} / ${formatDelay(Math.max(...delays))}` : '—'}</dd>
    </dl>
  </section>;
}

type TraceRecordingSession = {run:SimulationState; apply:(points:Point[])=>void};

function personalBestSummary(map:StoredRoom) {
  const best = map.local.personalBest;
  switch (modeFor(map.definition)) {
    case 'survival': return {label:'Best time',value:best?.mode==='survival' ? `${best.seconds.toFixed(2)} s` : '—'};
    case 'tracer': return {
      label:best?.mode==='tracer' && best.scoringVersion!==traceScoringVersion(map.definition.traceDifficulty)
        ? 'Best accuracy (previous rules)' : 'Best accuracy',
      value:best?.mode==='tracer' ? `${best.accuracy.toFixed(1)}%` : '—',
    };
    case 'navigation': return {label:'Verification',value:best?.mode==='navigation' ? 'Verified' : 'Not verified'};
    case 'freestyle': return null;
  }
}

function loadInitialLibrary():MapLibrary {
  let saved:MapLibrary;
  try {
    saved = loadLibrary();
  } catch (error) {
    startupError = (error as Error).message;
    return {rooms:[],folders:[]};
  }

  const installed = installPrebuiltMaps(saved);
  if (installed!==saved) {
    try { saveLibrary(installed); }
    catch (error) { startupError = (error as Error).message; }
  }
  return installed;
}

function LeaveFreestyleDialog({onCancel,onLeave}:{onCancel:()=>void;onLeave:()=>void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.showModal()},[]);
  return <dialog ref={dialog} className="modal appearance" aria-labelledby="leave-freestyle-title"
    onCancel={event=>{event.preventDefault();onCancel()}}>
    <h2 id="leave-freestyle-title">End Freestyle session?</h2>
    <p>Returning to Maps ends this session and clears the live arena.</p>
    <div className="actions">
      <button type="button" onClick={onCancel} autoFocus>Stay</button>
      {button('Return to Maps',onLeave,'danger')}
    </div>
  </dialog>;
}

function App(){const[library,setLibrary]=useState(loadInitialLibrary),[selectedId,setSelectedId]=useState<string|null>(null),[screen,setScreen]=useState<'home'|'editor'|'game'>('home'),[returnScreen,setReturnScreen]=useState<'home'|'game'>('home'),[modal,setModal]=useState<'import'|'library-import'|'library-export'|'appearance'|'json'|'delete'|'description'|'settings'|'leave-freestyle'|null>(null),[message,setMessage]=useState(startupError),[importText,setImportText]=useState(''),[gameRun,setRun]=useState<SimulationState|null>(null),[recording,setRecording]=useState<TraceRecordingSession|null>(null),[time,setTime]=useState(0),[diagnosticsOpen,setDiagnosticsOpen]=useState(false),[displayMode,setDisplayMode]=useState<SnakeDisplayMode>('snake'),[legacyColors]=useState(loadColors),[actionMapId,setActionMapId]=useState<string|null>(null);const {rooms,folders} = library;
const [folderDialog,setFolderDialog] = useState<FolderAction|null>(null);
const [docsOpen,setDocsOpen] = useState(false);
const [screenCamOpen,setScreenCamOpen] = useState(false);
const [screenCam,setScreenCam] = useState(loadScreenCamSettings);
const recordingClock = useRef(0);
const gameMapRef = useRef<HTMLDivElement>(null);
const pendingCaptures = useRef(new Set<'screen'|'map'>());
const orderedMaps = [...rooms].sort((a,b)=>Number(b.local.starred === true) - Number(a.local.starred === true));
const chosen = orderedMaps.find(map=>map.id===selectedId) ?? orderedMaps[0] ?? null;const save=(rooms:StoredRoom[],nextFolders=folders,installedPrebuiltMaps=library.installedPrebuiltMaps)=>{try{const next={rooms,folders:nextFolders,installedPrebuiltMaps};saveLibrary(next);setLibrary(next);setMessage('');return true}catch(e){setMessage((e as Error).message);return false}};const update=(r:StoredRoom)=>save(rooms.map(x=>x.id===r.id?r:x));const baseTimeRef=useRef(0),paintRunRef=useRef<(()=>void)|null>(null),resetRunViewRef=useRef<(()=>void)|null>(null);
const mapColors = chosen?.local.colors;
const colors = useMemo(()=>({...legacyColors,...mapColors}),[legacyColors,mapColors]);
const chosenBest = chosen && personalBestSummary(chosen);
const arenaDimensions = chosen && formatArenaDimensions(chosen.definition.arena);
const run = recording?.run ?? gameRun;
const hudAccuracy = run?.trace ? (run.result ? traceAccuracy(run.trace) : liveTraceAccuracy(run.trace)) : null;
const playing = screen==='game' || recording!==null;
const clock = recording ? recordingClock : baseTimeRef;
const session = run?.freestyleSession;
const runClockActive = playing || (screen==='editor' && returnScreen==='game' && Boolean(session));
const respawnCountdown = session?.respawn ? Math.max(0,Math.ceil(session.respawn.readyAt-time)) : 0;
useEffect(()=>{
  if (!screenCam.enabled || !playing || !run) return;
  const capture = async (event:KeyboardEvent) => {
    if ((event.key!=='1' && event.key!=='2') || event.defaultPrevented || event.repeat || event.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])')) return;
    if (document.querySelector('dialog[open],[role="dialog"][aria-modal="true"]')) return;
    event.preventDefault();
    const kind = event.key==='1' ? 'screen' : 'map';
    const visibleCanvas = gameMapRef.current?.querySelector('canvas');
    if (!visibleCanvas || pendingCaptures.current.has(kind)) return;
    pendingCaptures.current.add(kind);
    try {
      const blob = await capturePNG(kind,screenCam,run,visibleCanvas,colors,displayMode);
      const name = run.room.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'pltrainer';
      const timestamp = new Date().toISOString().replace(/[:.]/g,'-');
      downloadBlob(blob,`${name}-${kind}-${timestamp}.png`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The capture could not be downloaded.');
    } finally {
      pendingCaptures.current.delete(kind);
    }
  };
  window.addEventListener('keydown',capture);
  return ()=>window.removeEventListener('keydown',capture);
},[screenCam,playing,run,colors,displayMode]);
const [countdownRemaining,setCountdownRemaining] = useState(0);
const visibleCountdown = run?.result ? respawnCountdown : countdownRemaining;
const frameDiagnostics = useRef<FrameDiagnostics>({fps:null,turnDelaysMs:[]});
const resetRunClock = (next:SimulationState,clock:{current:number}) => {
  const countdown = next.room.countdown ?? 0;
  clock.current = performance.now()/1000 + countdown;
  setCountdownRemaining(Math.ceil(countdown));
  setTime(0);
  frameDiagnostics.current = {fps:null,turnDelaysMs:[]};
  setMessage('');
};
const start = (map:StoredRoom|null = chosen) => {
  if (!map) return;
  try {
    const next = createRun(map.definition);
    setSelectedId(map.id);
    beginFreestyleSession(next);
    resetRunClock(next,baseTimeRef);
    setRun(next);
    setScreen('game');
  } catch (error) {
    setMessage((error as Error).message);
  }
};
const leaveMap = () => {
  if (session) setModal('leave-freestyle');
  else setScreen('home');
};
const respawn = () => {
  if (!run?.freestyleSession) {start();return;}
  if (!run.result) return;
  const now = performance.now()/1000-baseTimeRef.current;
  advanceTo(run,now);
  requestFreestyleRespawn(run);
  advanceTo(run,now);
  frameDiagnostics.current = {fps:null,turnDelaysMs:[]};
  setTime(run.freestyleSession.time);
  paintRunRef.current?.();
};
const startRecording:StartTraceRecording = (draft,apply) => {
  if (!chosen) return;
  try {
    const next = createTraceRecording(draft);
    resetRunClock(next,recordingClock);
    setRecording({run:next,apply});
  } catch (error) {
    setMessage((error as Error).message);
  }
};
const closeRecording = () => {
  setRecording(null);
};
const recordingPoints = recording?.run.recordedPath ?? [];
const canConfirmTrace = recording?.run.result?.kind === 'completed' &&
  recordingPoints.length >= 2 && recordingPoints.length <= maxTraceVertices;
const confirmRecording = () => {
  if (!recording || !canConfirmTrace) return;
  recording.apply(recordingPoints.map(point=>({...point})));
  closeRecording();
};
const openEditor = (map:StoredRoom|null = chosen) => {
  if (!map) return;
  setSelectedId(map.id);
  setReturnScreen(screen==='game' ? 'game' : 'home');
  setScreen('editor');
};
const finish = (s:SimulationState) => {
  setTime(s.freestyleSession?.time ?? s.time);
  if (s.recordedPath) {
    setRecording(current=>current?.run===s ? {...current} : current);
    return;
  }
  if (!chosen || !s.result || !sameCourse(chosen.definition,s.room)) return;
  const previousBest = chosen.local.personalBest;
  const personalBest = bestAfterRun(previousBest,s);
  if (s.result.kind!=='death' && personalBest===previousBest) return;
  const lastDeath = s.result.kind==='death' ? {...s.result.position} : chosen.local.lastDeath;
  update({...chosen,local:{...chosen.local,lastDeath,personalBest}});
};
const finishRecording = (timestamp = performance.now()) => {
  const elapsed = timestamp/1000-recordingClock.current;
  if (!recording || recording.run.result || elapsed < 0) return;
  endTraceRecording(recording.run,elapsed);
  paintRunRef.current?.();
  frameDiagnostics.current.fps = null;
  finish(recording.run);
};
useEffect(() => {
  if (!runClockActive || !run || (run.result && !run.freestyleSession)) return;

  const startedAt = clock.current;
  let remaining = Math.ceil(run.room.countdown ?? 0);
  let lastUi = performance.now();
  let lastAccuracy = run.trace && liveTraceAccuracy(run.trace)?.toFixed(1);
  let fpsStart: number | null = null;
  let frameCount = 0;
  let sampledTurnAt = run.lastTurnAt;
  let frame: number | undefined;
  let timer: number | undefined;

  const cancelScheduledTick = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    if (timer !== undefined) window.clearTimeout(timer);
    frame = timer = undefined;
  };

  const tick = (frameTime?:number) => {
    cancelScheduledTick();
    if (run.result && !run.freestyleSession) return;
    const previousResult = run.result;
    const previousLife = run.freestyleSession?.lifeStartedAt;
    const now = performance.now();
    const elapsed = now / 1000 - startedAt;
    const secondsLeft = Math.max(0,Math.ceil(-elapsed));
    if (secondsLeft !== remaining) {
      remaining = secondsLeft;
      setCountdownRemaining(remaining);
    }
    if (elapsed < 0) {
      scheduleTick();
      return;
    }
    // Timers can be throttled in hidden tabs. Advance by the full elapsed
    // time so the simulator still sweeps the path and finds any collision.
    advanceTo(run,elapsed);
    const paint = document.hidden || !playing ? null : paintRunRef.current;
    if (paint) paint();
    if (paint && frameTime !== undefined) {
      if (fpsStart === null) fpsStart = frameTime;
      else {
        frameCount++;
        const elapsed = frameTime - fpsStart;
        if (elapsed >= 500) {
          frameDiagnostics.current.fps = 1000 * frameCount / elapsed;
          fpsStart = frameTime;
          frameCount = 0;
        }
      }

      if (run.lastTurnAt !== sampledTurnAt && run.lastTurnInputAt !== null &&
          run.distanceTravelled > run.lastTurnDistance + 1e-10) {
        const delays = frameDiagnostics.current.turnDelaysMs;
        if (delays.length === turnSampleLimit) delays.shift();
        delays.push(Math.max(0, performance.now() - (startedAt + run.lastTurnInputAt) * 1000));
        sampledTurnAt = run.lastTurnAt;
      }
    } else if (frameTime === undefined) {
      // Skip turns during hidden-tab catch-up when no animation frame showed them.
      sampledTurnAt = run.lastTurnAt;
    }
    if (run.result && run.result!==previousResult) {
      frameDiagnostics.current.fps = null;
      finish(run);
    }
    if (run.result && !run.freestyleSession) return;
    if (!document.hidden && playing) {
      const accuracy = run.trace && liveTraceAccuracy(run.trace)?.toFixed(1);
      if (previousLife!==run.freestyleSession?.lifeStartedAt || accuracy!==lastAccuracy || now-lastUi>=100) {
        setTime(run.freestyleSession?.time ?? run.time);
        lastAccuracy = accuracy;
        lastUi = now;
      }
    }
    scheduleTick();
  };

  function scheduleTick() {
    if (document.hidden) timer = window.setTimeout(tick, 100);
    else frame = requestAnimationFrame(tick);
  }

  const visibilityChanged = () => {
    fpsStart = null;
    frameCount = 0;
    frameDiagnostics.current.fps = null;
    // A collision may already have been recorded by a hidden-tab tick.
    if (run.result && !run.freestyleSession) {
      if (!document.hidden) paintRunRef.current?.();
      return;
    }
    tick();
    if (!document.hidden && playing) setTime(run.freestyleSession?.time ?? run.time);
  };

  scheduleTick();
  document.addEventListener('visibilitychange', visibilityChanged);
  return () => {
    cancelScheduledTick();
    document.removeEventListener('visibilitychange', visibilityChanged);
  };
},[clock,playing,run,runClockActive]);
useEffect(()=>{
  if (!playing || !run) return;
  const heldShift = new Set<string>();
  const isShift = (event:KeyboardEvent) => event.code==='ShiftLeft' || event.code==='ShiftRight';
  const setBoost = (held:boolean,timeStamp:number) => queueManualBoost(
    run,held,Math.max(0,timeStamp/1000-clock.current),
  );
  const press = (event:KeyboardEvent) => {
    if (run.result || !isShift(event) || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable=true],dialog')) return;
    if (!heldShift.size) setBoost(true,event.timeStamp);
    heldShift.add(event.code);
  };
  const release = (event:KeyboardEvent) => {
    if (heldShift.delete(event.code) && !heldShift.size) setBoost(false,event.timeStamp);
  };
  const clearBoost = () => {
    if (!heldShift.size) return;
    heldShift.clear();
    setBoost(false,performance.now());
  };
  const releaseWhenHidden = () => {
    if (document.hidden) clearBoost();
  };

  window.addEventListener('keydown',press);
  window.addEventListener('keyup',release);
  window.addEventListener('blur',clearBoost);
  document.addEventListener('visibilitychange',releaseWhenHidden);
  return ()=>{
    window.removeEventListener('keydown',press);
    window.removeEventListener('keyup',release);
    window.removeEventListener('blur',clearBoost);
    document.removeEventListener('visibilitychange',releaseWhenHidden);
  };
},[clock,playing,run]);
useEffect(()=>{
  const key = (e:KeyboardEvent) => {
    if (modal) return;
    const target = e.target as HTMLElement;
    if (target.closest('input,textarea,select,[contenteditable=true],dialog')) return;
    if ((playing || screen==='editor') && e.code==='KeyX' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      if (!e.repeat) setDisplayMode(nextDisplayMode);
      return;
    }
    if (!playing || !run) return;
    if (recording && !run.result && e.code==='Space' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      if (!e.repeat) finishRecording(e.timeStamp);
      return;
    }
    if (e.code==='KeyI' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      if (!e.repeat) setDiagnosticsOpen(open=>!open);
      return;
    }
    const map:Record<string,Direction> = {ArrowUp:'up',KeyW:'up',ArrowDown:'down',KeyS:'down',ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right'};
    if (!run.result && map[e.code]) {
      e.preventDefault();
      const elapsed = e.timeStamp/1000-clock.current;
      if (!e.repeat && elapsed >= 0) queueDirection(run,map[e.code],elapsed);
      return;
    }
    if (!recording && e.code==='KeyM' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) {
      e.preventDefault();
      leaveMap();
      return;
    }
    if (!run.result || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (e.code==='KeyC') {
      e.preventDefault();
      setModal('appearance');
      return;
    }
    if (recording) return;
    switch (e.code) {
      case 'Enter':
        if (!target.closest('button')) { e.preventDefault(); respawn(); }
        break;
      case 'KeyE': e.preventDefault(); openEditor(); break;
      case 'KeyP': e.preventDefault(); openPlayerSettings(); break;
      case 'KeyR': e.preventDefault(); resetRunViewRef.current?.(); break;
    }
  };
  window.addEventListener('keydown',key);
  return ()=>window.removeEventListener('keydown',key);
},[clock,playing,modal,run,recording,chosen,screen]);
const importRoom=(text:string)=>{try{const r=makeStored(validateRoom(JSON.parse(text))),next=[...rooms,r];if(save(next)){setSelectedId(r.id);setModal(null);setImportText('');setMessage('Map imported')}}catch(e){setMessage((e as Error).message)}};const actionMap = rooms.find(map=>map.id===actionMapId);
const openMapDialog = (map:StoredRoom, kind:'json'|'delete'|'description'|'settings') => {
  setActionMapId(map.id);
  setModal(kind);
};
const openPlayerSettings = (map:StoredRoom|null = chosen) => {
  if (map) openMapDialog(map,'settings');
};
const closeMapDialog = () => {
  setActionMapId(null);
  setModal(null);
};
const saveDefinition = (map:StoredRoom, definition:RoomDefinition) => {
  const personalBest = sameCourse(map.definition,definition) ? map.local.personalBest : undefined;
  const saved = {...map,definition,local:{...map.local,personalBest}};
  if (!update(saved)) return false;
  const returningToRun = screen==='game' || (screen==='editor' && returnScreen==='game');
  if (returningToRun && run && map.id===chosen?.id && run.mode===modeFor(definition)) {
    if (!run.freestyleSession && run.room.startingScore!==definition.startingScore) start(saved);
    else {
      if (run.freestyleSession) {
        const {startingScore,latencyMs,speedMultiplier,countdown,playerSpawnMode} = definition;
        Object.assign(run.room,{startingScore,latencyMs,speedMultiplier,countdown,playerSpawnMode});
      }
      run.room.playerLayer = definition.playerLayer;
      const styles = new Map(definition.obstacles.map(obstacle=>[obstacle.id,obstacle]));
      run.room.obstacles = run.room.obstacles.map(obstacle=>{
        const style = styles.get(obstacle.id);
        if (style && style.kind===obstacle.kind) {
          const {color,borderColor,tracerColor} = style;
          return {...obstacle,color,borderColor,tracerColor};
        }
        return obstacle;
      });
      paintRunRef.current?.();
    }
  }
  return true;
};
const deleteMap = (map:StoredRoom) => {
  const next = rooms.filter(item=>item.id!==map.id);
  if (!save(next)) return;
  if (chosen?.id===map.id) setSelectedId(null);
  closeMapDialog();
};
const download = (map:StoredRoom) => downloadJSON(
  roomJSON(map.definition),map.definition.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'.json',
);
const importLibrary = (backup:MapLibrary) => {
  const {rooms:maps,folders:incomingFolders} = backup;
  const merged = installPrebuiltMaps(mergeLibraries(library,backup));
  if ((maps.length || incomingFolders.length || backup.installedPrebuiltMaps?.length) &&
      !save(merged.rooms,merged.folders,merged.installedPrebuiltMaps)) return false;
  setMessage(maps.length ? `Imported ${maps.length} ${maps.length===1 ? 'map' : 'maps'}` : incomingFolders.length ? 'Folders imported.' : 'The backup is empty.');
  if (!rooms.length && maps.length) setSelectedId(maps[0].id);
  return true;
};
const renderMap = (map:StoredRoom) => {
  const best = personalBestSummary(map);
  return <li key={map.id} className={'map-entry '+(chosen?.id===map.id?'chosen':'')}>
    <div className="map-row">
      <div className="map-row-title">
        <div className="map-name-line">
          <button type="button" className="room-row" aria-pressed={chosen?.id===map.id}
            onClick={()=>setSelectedId(map.id)}><span className="map-name">{map.definition.name}</span></button>
          {map.definition.description && <MapDescriptionButton name={map.definition.name}
            onOpen={()=>openMapDialog(map,'description')}/>}
        </div>
        <span className="map-mode">{gameModeNames[modeFor(map.definition)]}</span>
      </div>
      {best && <span className="map-record">{best.label!=='Verification' && <>{best.label} </>}<strong>{best.value}</strong></span>}
    </div>
    <button type="button" className="map-star" aria-label={`Star ${map.definition.name}`}
      aria-pressed={map.local.starred === true} title={map.local.starred ? 'Unstar map' : 'Star map'}
      onClick={()=>{
        if(update({...map,local:{...map.local,starred:!map.local.starred}}) && chosen) setSelectedId(chosen.id);
      }}>
      <span aria-hidden="true">{map.local.starred ? '★' : '☆'}</span>
    </button>
    <div className="actions compact map-actions" role="group" aria-label={`Actions for ${map.definition.name}`}>
      {button('Play',()=>start(map),'primary')}
      {button('Edit',()=>openEditor(map))}
      {button('Player settings',()=>openPlayerSettings(map))}
      {button('JSON',()=>openMapDialog(map,'json'))}
      {button('Colors',()=>{setSelectedId(map.id);setModal('appearance')})}
      {folders.length>0 && button('Move',()=>setFolderDialog({kind:'move',map}))}
      {button('Delete',()=>openMapDialog(map,'delete'),'quiet')}
    </div>
  </li>;
};
const foldersByParent = groupFolders(folders);
const mapsByFolder = new Map<string|undefined,StoredRoom[]>();
for (const map of orderedMaps) {
  const siblings = mapsByFolder.get(map.folderId);
  if (siblings) siblings.push(map);
  else mapsByFolder.set(map.folderId,[map]);
}
const renderLibraryLevel = (parentId?:string):React.ReactNode => <>
  {mapsByFolder.get(parentId)?.map(renderMap)}
  {foldersByParent.get(parentId)?.map(folder=><li className="map-folder" key={folder.id}>
    <details open>
      <summary>{folder.name}</summary>
      <div className="folder-contents">
        <div className="actions compact">
          {button('Folder settings',()=>setFolderDialog({kind:'edit',folder}))}
          {button('New subfolder',()=>setFolderDialog({kind:'new',parentId:folder.id}))}
        </div>
        <ul>{renderLibraryLevel(folder.id)}</ul>
      </div>
    </details>
  </li>)}
</>;
return <>
  {screen==='home' && <div className="screen home">
    <aside className="library" aria-label="Map library">
      <header className="library-brand">
        <h1>PLTrainer <span>v{version}</span></h1>
        <div className="actions compact">
          <button type="button" className="side-brackets" aria-haspopup="dialog" onClick={()=>setDocsOpen(true)}>Docs</button>
          <button type="button" className="side-brackets" aria-haspopup="dialog" onClick={()=>setScreenCamOpen(true)}>ScreenCam Settings</button>
        </div>
      </header>
      <header className="library-header">
        <h2>Maps</h2>
        <div className="actions compact">
          {button('New map',()=>{
            const map=makeStored(newRoom(`Map ${rooms.length+1}`));
            if(save([...rooms,map]))setSelectedId(map.id);
          },'side-brackets')}
          {button('Import map',()=>setModal('import'),'side-brackets')}
          {button('New folder',()=>setFolderDialog({kind:'new'}),'side-brackets')}
        </div>
      </header>
      <ul className="room-list">
        {renderLibraryLevel()}
      </ul>
      <div className="actions compact library-backup" role="group" aria-label="Library backup">
        {button('Export library',()=>setModal('library-export'),'side-brackets')}
        {button('Import library',()=>setModal('library-import'),'side-brackets')}
      </div>
    </aside>
    <main className="home-main">
      {chosen ? <>
        <header className="map-preview-header">
          <div className="map-name-line">
            <h1>{chosen.definition.name}</h1>
            {chosen.definition.description && <MapDescriptionButton name={chosen.definition.name}
              onOpen={()=>openMapDialog(chosen,'description')}/>}
          </div>
          <dl className="map-details">
            <div><dt>Gamemode</dt><dd>{gameModeNames[modeFor(chosen.definition)]}</dd></div>
            {arenaDimensions && <div><dt>Arena size</dt>
              <dd>{arenaDimensions} world units</dd>
            </div>}
            <div><dt>Starting score</dt><dd>{(chosen.definition.startingScore ?? 0).toLocaleString()} pts</dd></div>
            {chosen.definition.bots?.length ? <div><dt>Opponents</dt><dd>{chosen.definition.bots.length} {chosen.definition.bots.length===1 ? 'bot' : 'bots'}</dd></div> : null}
            <div><dt>Additional latency</dt><dd>{(chosen.definition.latencyMs ?? 0).toLocaleString()} ms</dd></div>
            {chosenBest && <div><dt>{chosenBest.label}</dt><dd>{chosenBest.value==='—' ? 'No runs yet' : chosenBest.value}</dd></div>}
          </dl>
        </header>
        <div className="preview">
          <CanvasView key={chosen.id} room={chosen.definition} colors={colors} allowNavigation/>
        </div>
      </> : <p className="empty">Create or import a map to begin.</p>}
    </main>
  </div>}
  {docsOpen && <TrainerDocs onClose={()=>setDocsOpen(false)}/>}
  {screenCamOpen && <ScreenCamDialog settings={screenCam} onClose={()=>setScreenCamOpen(false)}
    onChange={settings=>{
      setScreenCam(settings);
      try { saveScreenCamSettings(settings); }
      catch { setMessage('ScreenCam settings could not be saved for your next visit.'); }
    }}/>}
  {folderDialog && <FolderDialog action={folderDialog} folders={folders}
    onClose={()=>setFolderDialog(null)}
    onSave={(name,parentId)=>{
      if (folderDialog.kind==='move') {
        return update({...folderDialog.map,folderId:parentId});
      }
      if (folderDialog.kind==='new') {
        return save(rooms,[...folders,{id:crypto.randomUUID(),name,parentId}]);
      }
      return save(rooms,folders.map(folder=>folder.id===folderDialog.folder.id ? {...folder,name,parentId} : folder));
    }}
    onRemove={folderDialog.kind==='edit' ? ()=>{
      const next = removeFolder(library,folderDialog.folder.id);
      return save(next.rooms,next.folders);
    } : undefined}/>}
  {modal==='library-export' && <LibraryExportConfirm onClose={()=>setModal(null)}
    onConfirm={()=>{
      downloadJSON(exportLibrary(library,legacyColors),'pltrainer-library.json');
      setModal(null);
    }}/>}
  {actionMap && (modal==='json' || modal==='delete') &&
    <MapDialog key={`${modal}:${actionMap.id}`} map={actionMap} kind={modal}
      onClose={closeMapDialog} onDelete={()=>deleteMap(actionMap)} onDownload={()=>download(actionMap)}/>}
  {actionMap && modal==='description' &&
    <MapDescriptionDialog name={actionMap.definition.name} description={actionMap.definition.description} onClose={closeMapDialog}/>}
  {actionMap && modal==='settings' && <PlayerSettingsDialog key={actionMap.id} definition={actionMap.definition}
    hasPersonalBest={Boolean(actionMap.local.personalBest)} onClose={closeMapDialog} onSave={settings=>{
      if (saveDefinition(actionMap,validateRoom({...actionMap.definition,...settings}))) {
        setSelectedId(actionMap.id);
        closeMapDialog();
      }
    }}/>}
  {modal==='leave-freestyle' && <LeaveFreestyleDialog onCancel={()=>setModal(null)} onLeave={()=>{
    setModal(null);
    setRun(null);
    setScreen('home');
  }}/>}
  {screen==='editor' && chosen && <div hidden={recording!==null}>
    <Editor key={chosen.id} stored={chosen} colors={colors} displayMode={displayMode} onRecordTrace={startRecording}
      liveFreestyle={returnScreen==='game' && Boolean(gameRun?.freestyleSession)}
      onSave={definition=>{
        if (saveDefinition(chosen,definition)) {
          setScreen((returnScreen==='game' && gameRun?.freestyleSession) ||
            modeFor(chosen.definition)===modeFor(definition) ? returnScreen : 'home');
        }
      }} onCancel={()=>setScreen(returnScreen)}/>
  </div>}
  {playing && run && <div className="screen game">
    <div className="game-map" ref={gameMapRef}>
      <CanvasView room={run.room} run={run} drawRef={paintRunRef} resetViewRef={resetRunViewRef} displayMode={displayMode} colors={colors}/>
    </div>
    {visibleCountdown>0 && <div className="game-countdown" role="status">
      <span>{run.result ? 'Respawning in' : 'Starting in'}</span><strong>{visibleCountdown}</strong>
    </div>}
    <dl className="game-status" aria-label="Run stats">
      {run.mode!=='tracer' && <div className="game-primary-stat"><dt>Score:</dt><dd>{Math.floor(run.bodyState.score + 1e-9).toLocaleString()}</dd></div>}
      {run.trace && <div className="game-primary-stat"><dt>Accuracy:</dt><dd>{hudAccuracy===null ? '—' : <>{hudAccuracy.toFixed(1)}<small>%</small></>}</dd></div>}
      {run.passiveTargets &&
        <div><dt>Bots active:</dt><dd>{run.passiveTargets.filter(({snake})=>!snake.result).length}/{run.passiveTargets.length}</dd></div>}
      {!recording && (run.mode==='survival' || run.result) &&
        <div><dt>Time:</dt><dd>{((run.result?.elapsed ?? time)-(session?.lifeStartedAt ?? 0)).toFixed(2)} <small>s</small></dd></div>}
    </dl>
    <aside className={`game-overlay${run.result ? ' game-overlay-expanded' : ''}`} aria-label="Run controls">
      <header className="game-hud">
        <div className="actions compact">
          {!run.result && <span className="boost-shortcut">Boost <em>(Shift)</em></span>}
          {button(displayModeLabels[nextDisplayMode(displayMode)],()=>setDisplayMode(nextDisplayMode),'','X')}
          <button type="button" aria-keyshortcuts="I" aria-expanded={diagnosticsOpen} aria-controls="game-diagnostics"
            onClick={()=>setDiagnosticsOpen(open=>!open)}>Diagnostics <em>(I)</em></button>
          {run.result && button('Colors',()=>setModal('appearance'),'','C')}
          {!recording && button('Maps',leaveMap,'','M')}
          {recording && !run.result && <>
            <button type="button" className="primary" aria-keyshortcuts="Space" disabled={countdownRemaining>0}
              onClick={()=>finishRecording()}>Finish trace <em>(Space)</em></button>
            {button('Exit',closeRecording)}
          </>}
        </div>
      </header>
      {recording && run.result && <section className="outcome">
        {canConfirmTrace && <h2>Use this trace?</h2>}
        <p>{canConfirmTrace ? 'Confirm replaces the target trace in your draft.'
          : run.result.kind==='death' ? 'Retry and press Space to finish the trace.'
          : recordingPoints.length > maxTraceVertices ? `Use at most ${maxTraceVertices} vertices. Retry with a shorter route.`
          : 'Move away from the start before finishing the trace.'}</p>
        <div className="actions">
          <button type="button" className="primary" disabled={!canConfirmTrace} onClick={confirmRecording}>Confirm</button>
          {button('Retry',()=>startRecording(recording.run.room,recording.apply))}
          {button('Exit',closeRecording)}
        </div>
      </section>}
      {!recording && run.result && <section className="outcome">
        {(session || run.passiveTargets) && run.result.kind==='death' && <p role="status">{!session && run.result.detail==='opponent' && run.passiveTargets?.some(({snake})=>snake.snakeId===run.result?.opponentId &&
              snake.result?.elapsed===run.result?.elapsed) ? 'Both snakes crashed.'
          : run.result.detail==='opponent' ? 'You hit the target.' : 'You crashed.'}</p>}
        {run.trace && <p className="trace-legend">
          <span><i aria-hidden="true" style={{borderColor:colors.targetPath,borderTopStyle:'dashed'}}/>Target path</span>
          <span><i aria-hidden="true" style={{borderColor:colors.traveledPath}}/>Your path</span>
        </p>}
        {session && respawnCountdown===0 && <p className="note" role="status">{session.respawn ?
          'Waiting for a clear spawn…'
          : 'The session is still running. Your last body is visible for review.'}</p>}
        <div className="actions compact">
          <button type="button" className="primary" aria-keyshortcuts="Enter" disabled={Boolean(session?.respawn)}
            onClick={respawn}>Respawn <em>(Enter)</em></button>
          {button('Reset view',()=>resetRunViewRef.current?.(),'','R')}
          {button('Edit map',()=>openEditor(),'','E')}
          {button('Player settings',()=>openPlayerSettings(),'','P')}
        </div>
      </section>}
    </aside>
    <Diagnostics run={run} metrics={frameDiagnostics.current} open={diagnosticsOpen}
      onClose={()=>setDiagnosticsOpen(false)}/>
  </div>}{message&&<div className="toast" role="status">{message}{button('×',()=>setMessage(''))}</div>}{modal==='library-import'&&<LibraryImport onImport={importLibrary} onClose={()=>setModal(null)}/>}{modal==='appearance'&&chosen&&<Appearance room={(screen==='game' && !recording ? run?.room : null) ?? chosen.definition}
  colors={colors} onChange={next=>update({...chosen,local:{...chosen.local,colors:{...mapColors,...next}}})}
  onClose={()=>setModal(null)}/>}{modal==='import'&&<div className="shade"><div className="modal" role="dialog" aria-modal="true" aria-label="Import map"><h2>Import map</h2><label>Upload a .json file<input type="file" accept=".json,application/json" onChange={async e=>{const f=e.target.files?.[0];if(f)importRoom(await f.text())}}/></label><label>Or paste map JSON<textarea value={importText} onChange={e=>setImportText(e.target.value)}/></label><div className="actions">{button('Cancel',()=>setModal(null))}{button('Import pasted JSON',()=>importRoom(importText),'primary')}</div></div></div>}</>};createRoot(document.getElementById('root')!).render(<App/>);
