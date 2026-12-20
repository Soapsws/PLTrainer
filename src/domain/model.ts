import type { Colors } from '../rendering/colors.ts';
import { cardinalRotation, fitObstacle, obstacleBounds, obstacleContains, obstacleEpsilon } from './obstacles.ts';
import { minSnakeThickness, maxSnakeThickness } from '../physics/snake-size.ts';

export type Direction = 'up' | 'down' | 'left' | 'right';
export type Point = { x: number; y: number };
export type Rect = Point & { width: number; height: number };
export type Obstacle = Rect & { id: string; boostable: boolean; kind?:'snake-segment'; rotation?:number;
  color?:string; borderColor?:string; tracerColor?:string };
export type PlayerLayer = 'above'|'below';
export const gameModes = ['freestyle','navigation','tracer','survival'] as const;
export const maxTraceVertices = 500;
export const maxHotspots = 100;
export const traceDifficulties = ['easy','medium','hard','pro'] as const;
export type TraceDifficulty = typeof traceDifficulties[number];
export const defaultTraceDifficulty: TraceDifficulty = 'medium';
export type GameMode = typeof gameModes[number];
export const gameModeNames: Record<GameMode,string> = {
  freestyle:'Freestyle', navigation:'Navigation', tracer:'Tracer', survival:'Survival',
};
export type TimingBounds = {min:number; max:number};
export type HotspotTiming = number | TimingBounds;
export type Hotspot = Point & {
  id:string; radius:number; start:HotspotTiming; warning:HotspotTiming; active:HotspotTiming;
  /** Delay from the end of lethality to the next warning. */
  repeat?:HotspotTiming;
};

export function timingBounds(timing:HotspotTiming):TimingBounds {
  return typeof timing==='number' ? {min:timing,max:timing} : timing;
}
export const maxBots = 8;
export const defaultBotRespawnDelay = 3;
export type SpawnMode = 'fixed'|'random';
export type SpawnPoint = Point & {direction:Direction};
export const botTypeNames = {'passive-heuristic':'Passive Heuristic'} as const;
export type BotType = keyof typeof botTypeNames;
export type BotDefinition = SpawnPoint & {id:string; type:BotType; spawnMode:SpawnMode;
  respawnDelay:number; startingScore:number; patrol?:Rect};
export type RoomDefinition = { schemaVersion: 1; name: string; description?: string; countdown?: number; startingScore?: number; latencyMs?: number; speedMultiplier?: number; playerLayer?:PlayerLayer; playerSpawnMode?:SpawnMode; arena: { width: number; height: number }; spawn: SpawnPoint; obstacles: Obstacle[]; goal: Rect | null; food?: Point[]; mode?:GameMode; trace?:Point[]; traceDifficulty?:TraceDifficulty; hotspots?:Hotspot[]; bots?:BotDefinition[] };
export type PersonalBest =
  | {mode:'survival'; seconds:number}
  | {mode:'tracer'; accuracy:number; scoringVersion?:number}
  | {mode:'navigation'};
export type RoomLocalState = { lastDeath: Point | null; starred?: boolean; personalBest?: PersonalBest; colors?: Partial<Colors> };
export type StoredRoom = { id: string; folderId?: string; definition: RoomDefinition; local: RoomLocalState };
export const directions: Direction[] = ['up','down','left','right'];
export const vector: Record<Direction, Point> = {up:{x:0,y:-1},down:{x:0,y:1},left:{x:-1,y:0},right:{x:1,y:0}};
export function cloneRoom(room: RoomDefinition): RoomDefinition { return structuredClone(room); }
export function newRoom(name = 'Untitled room'): RoomDefinition { return {schemaVersion:1,name,countdown:0,arena:{width:40,height:28},spawn:{x:5,y:14,direction:'right'},obstacles:[{id:'obstacle-1',x:14,y:4,width:2,height:14,boostable:true},{id:'obstacle-2',x:25,y:10,width:3,height:13,boostable:false}],goal:null}; }
/** Older maps encode their mode by whether they have a goal. */
export function modeFor(room: RoomDefinition): GameMode {
  return room.mode ?? (room.goal ? 'navigation' : 'freestyle');
}
export function defaultNavigationGoal({width,height}:RoomDefinition['arena']):Rect {
  return {x:width*.8,y:height*.4,width:width*.08,height:height*.2};
}

export function switchRoomMode(room: RoomDefinition, mode: GameMode) {
  if (mode === modeFor(room)) return;
  room.mode = mode;
  room.goal = mode === 'navigation' ? defaultNavigationGoal(room.arena) : null;
  delete room.trace;
  delete room.traceDifficulty;
  delete room.hotspots;
  if (mode === 'survival') {
    const {width,height} = room.arena;
    const radius = Math.min(2,Math.min(width,height)*.12);
    room.hotspots = [.35,.5,.65].map((fraction,index)=>({
      id:`hotspot-${index+1}`,x:width*fraction,y:height*(index===1 ? .6 : .42),
      radius,start:1+index,warning:3,active:2,repeat:9,
    }));
  }
}
export function insideArena(p:Point, arena:{width:number;height:number}) {
  return p.x>0 && p.y>0 && p.x<arena.width && p.y<arena.height;
}
export function directionBetween(a:Point,b:Point):Direction {
  if (a.y === b.y) return b.x > a.x ? 'right' : 'left';
  return b.y > a.y ? 'down' : 'up';
}
export function traceEndpoint(points:readonly Point[], arena:RoomDefinition['arena']):Rect|null {
  const end = points.at(-1), previous = points.at(-2);
  if (!end || !previous || !insideArena(end,arena)) return null;
  const heading = vector[directionBetween(previous,end)];
  const size = 1.6;
  const x = end.x + (heading.x < 0 ? -size : heading.x === 0 ? -size/2 : 0);
  const y = end.y + (heading.y < 0 ? -size : heading.y === 0 ? -size/2 : 0);
  const left = Math.max(0,x), top = Math.max(0,y);
  return {x:left,y:top,width:Math.min(arena.width,x+size)-left,height:Math.min(arena.height,y+size)-top};
}
export function roomGoal(room:RoomDefinition):Rect|null {
  const mode = modeFor(room);
  if (mode === 'tracer') return room.goal ?? traceEndpoint(room.trace ?? [],room.arena);
  return mode === 'navigation' ? room.goal : null;
}
export function hotspotBounds(spot:Pick<Hotspot,'x'|'y'|'radius'>, progress = 1):Rect {
  const half = spot.radius * progress;
  return {x:spot.x-half,y:spot.y-half,width:2*half,height:2*half};
}
export function contains(r: Rect,p: Point): boolean { return p.x >= r.x && p.x <= r.x+r.width && p.y >= r.y && p.y <= r.y+r.height; }
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const isHexColor = (value:unknown):value is string => typeof value==='string' && /^#[\da-f]{6}$/i.test(value);
function validateTiming(value:unknown, label:string, minimum:number):HotspotTiming {
  const bounds = typeof value==='number' ? timingBounds(value) : value as Partial<TimingBounds>|null;
  if (!bounds || !finite(bounds.min) || !finite(bounds.max) || bounds.min<minimum) {
    throw new Error(`Hotspot ${label} bounds must be at least ${minimum} s.`);
  }
  if (bounds.max<bounds.min) throw new Error(`Hotspot ${label} maximum must be at least its minimum.`);
  return bounds.min===bounds.max ? bounds.min : {min:bounds.min,max:bounds.max};
}

export function validateHotspotTimings(spot:Pick<Hotspot,'start'|'warning'|'active'|'repeat'>) {
  const start = validateTiming(spot.start,'first warning',0);
  const warning = validateTiming(spot.warning,'warning duration',.05);
  const active = validateTiming(spot.active,'lethal duration',.05);
  const repeat = spot.repeat===undefined ? undefined : validateTiming(spot.repeat,'respawn delay',0);
  const firstLethalEnd = timingBounds(start).max+timingBounds(warning).max+timingBounds(active).max;
  if (!finite(firstLethalEnd+(repeat===undefined ? 0 : timingBounds(repeat).max))) {
    throw new Error('The hotspot timing is too large.');
  }
  return {start,warning,active,...(repeat!==undefined && {repeat})};
}

function rect(v: any, label: string, arena?: {width:number;height:number}): asserts v is Rect {
  if (!v || !finite(v.x) || !finite(v.y) || !finite(v.width) || !finite(v.height) || v.width <= 0 || v.height <= 0) throw new Error(`${label}: x/y must be finite and width/height positive`);
  if (arena && (v.x < 0 || v.y < 0 || v.x+v.width > arena.width || v.y+v.height > arena.height)) throw new Error(`${label}: outside arena`);
}
export function validateRoom(value: unknown): RoomDefinition {
  return parseRoom(value,false);
}

export function readSavedRoomDefinition(value:unknown):RoomDefinition {
  const room = parseRoom(value,true);
  const protectedPoints = [room.spawn,...(room.trace?.slice(0,1) ?? []),...(room.food ?? []),
    ...(room.bots ?? [])];
  room.obstacles = room.obstacles.map(obstacle=>{
    const angle = obstacle.rotation ?? 0;
    if (angle%90===0) return obstacle;
    const rotation = cardinalRotation(angle);
    const fitted = fitObstacle<Obstacle>({...obstacle,rotation},room.arena);
    // A historical map may depend on diagonal geometry to fit or keep a spawn clear.
    if (!fitted || protectedPoints.some(point=>obstacleContains(fitted,point))) return obstacle;
    if (!rotation) delete fitted.rotation;
    return fitted;
  });
  return room;
}

function parseRoom(value:unknown,allowLegacyRotation:boolean):RoomDefinition {
  const v = value as any;
  if (!v || typeof v !== 'object' || v.schemaVersion !== 1) throw new Error('Unsupported or missing schemaVersion (expected 1)');
  if (typeof v.name !== 'string' || !v.name.trim() || v.name.length > 80) throw new Error('Name must contain 1–80 characters');
  if (v.description!==undefined && typeof v.description!=='string') throw new Error('Map description must be text.');
  const description = v.description?.trim();
  const countdown = validateCountdown(v.countdown);
  const startingScore = validateStartingScore(v.startingScore);
  const latencyMs = validateLatency(v.latencyMs);
  const speedMultiplier = validateSpeedMultiplier(v.speedMultiplier);
  const {playerLayer,playerSpawnMode} = v;
  if (playerSpawnMode!==undefined && playerSpawnMode!=='fixed' && playerSpawnMode!=='random') {
    throw new Error('Player spawn mode must be fixed or random.');
  }
  if (playerLayer!==undefined && playerLayer!=='above' && playerLayer!=='below') {
    throw new Error('Player layer must be above or below.');
  }
  if (!v.arena || !finite(v.arena.width) || !finite(v.arena.height) || v.arena.width <= 0 || v.arena.height <= 0 || v.arena.width > 1000 || v.arena.height > 1000) throw new Error('Arena dimensions must be between 0 and 1000');
  if (v.mode !== undefined && !gameModes.includes(v.mode)) throw new Error('Unknown gamemode');
  const mode = modeFor(v);
  if (mode === 'navigation') {
    if (!v.goal) throw new Error('Navigation maps need a goal.');
  }
  if ((mode === 'navigation' || mode === 'tracer') && v.goal != null) rect(v.goal,'Goal',v.arena);
  if (mode === 'tracer' && (!Array.isArray(v.trace) || v.trace.length < 2)) {
    throw new Error('Tracer maps need a start point and at least one segment.');
  }
  const traceDifficulty = v.traceDifficulty === undefined ? defaultTraceDifficulty : v.traceDifficulty;
  if (mode === 'tracer') {
    if (!traceDifficulties.includes(traceDifficulty)) throw new Error('Unknown Tracer difficulty.');
    if (v.trace.length > maxTraceVertices) throw new Error(`Trace must have at most ${maxTraceVertices} vertices.`);
    for (const [i, point] of v.trace.entries()) {
      const previous = v.trace[i-1];
      if (!point || !finite(point.x) || !finite(point.y) || !insideArena(point,v.arena)) {
        throw new Error('Trace vertices must be inside the arena.');
      }
      if (previous && (previous.x === point.x) === (previous.y === point.y)) {
        throw new Error('Trace segments must be nonzero and horizontal or vertical.');
      }
    }
  }
  const traceSpawn = mode === 'tracer'
    ? {...v.trace[0],direction:directionBetween(v.trace[0],v.trace[1])}
    : null;
  // Legacy Tracer JSON could omit the shared spawn.
  const spawn = v.spawn ?? traceSpawn;
  if (!spawn || !finite(spawn.x) || !finite(spawn.y) || !directions.includes(spawn.direction)) throw new Error('Spawn needs finite x/y and a cardinal direction');
  if (spawn.x <= 0 || spawn.y <= 0 || spawn.x >= v.arena.width || spawn.y >= v.arena.height) throw new Error('Spawn must be inside arena');
  if (!Array.isArray(v.obstacles) || v.obstacles.length > 500) throw new Error('Obstacles must be an array of at most 500');
  const ids = new Set<string>();
  const obstacles = (v.obstacles as Obstacle[]).map((obstacle,index):Obstacle=>{
    const label = `Obstacle ${index+1}`;
    rect(obstacle,label);
    const {id,x,y,width,height,boostable,kind,rotation,color,borderColor,tracerColor} = obstacle;
    if (typeof id !== 'string' || !id || ids.has(id)) throw new Error(`${label}: id must be unique`);
    if (typeof boostable !== 'boolean') throw new Error(`${label}: boostable must be boolean`);
    if (kind!==undefined && kind!=='snake-segment') throw new Error(`${label}: unknown obstacle type`);
    if (rotation!==undefined && !finite(rotation)) throw new Error(`${label}: rotation must be finite`);
    if (kind==='snake-segment' && (height<minSnakeThickness || height>maxSnakeThickness)) {
      throw new Error(`${label}: snake thickness must be ${minSnakeThickness}–${maxSnakeThickness} world units`);
    }
    const angle = rotation===undefined ? 0 : ((rotation%360)+360)%360;
    if (!allowLegacyRotation && angle%90!==0) throw new Error(`${label}: use a cardinal rotation (0°, 90°, 180°, or 270°).`);
    if ([color,borderColor,tracerColor].some(value=>value!==undefined && !isHexColor(value))) {
      throw new Error(`${label}: colors must be six-digit hex values.`);
    }
    const result = {id,x,y,width,height,boostable,...(kind && {kind}),...(angle && {rotation:angle}),
      ...(color && {color}),...(!kind && borderColor && {borderColor}),...(kind && tracerColor && {tracerColor})};
    const bounds = obstacleBounds(result);
    if (![bounds.x,bounds.y,bounds.width,bounds.height].every(finite) ||
      bounds.x < -obstacleEpsilon || bounds.y < -obstacleEpsilon ||
      bounds.x+bounds.width > v.arena.width+obstacleEpsilon || bounds.y+bounds.height > v.arena.height+obstacleEpsilon) {
      throw new Error(`${label}: outside arena`);
    }
    ids.add(id);
    if (obstacleContains(result,spawn)) throw new Error('Spawn overlaps an obstacle');
    return result;
  });
  if (traceSpawn && obstacles.some(obstacle=>obstacleContains(obstacle,traceSpawn))) {
    throw new Error('Trace start overlaps an obstacle');
  }
  let hotspots:Hotspot[]|undefined;
  if (mode === 'survival' && v.hotspots !== undefined) {
    if (!Array.isArray(v.hotspots) || v.hotspots.length > maxHotspots) throw new Error(`Use at most ${maxHotspots} hotspots.`);
    const hotspotIds = new Set<string>();
    hotspots = v.hotspots.map((spot:Hotspot)=>{
      if (!spot || typeof spot.id !== 'string' || !spot.id || hotspotIds.has(spot.id)) throw new Error('Hotspots need unique IDs.');
      hotspotIds.add(spot.id);
      if (!finite(spot.x) || !finite(spot.y) || !insideArena(spot,v.arena) ||
          !finite(spot.radius) || spot.radius <= 0 || spot.radius > 1000) {
        throw new Error('Hotspots need a center inside the arena and a positive radius.');
      }
      const {id,x,y,radius} = spot;
      return {id,x,y,radius,...validateHotspotTimings(spot)};
    });
  }

  if (v.food !== undefined) {
    if (!Array.isArray(v.food) || v.food.length > 500) throw new Error('Food must be an array of at most 500 points');
    for (const point of v.food) {
      if (!point || !finite(point.x) || !finite(point.y) || point.x <= 0 || point.y <= 0 ||
          point.x >= v.arena.width || point.y >= v.arena.height ||
          obstacles.some(obstacle=>obstacleContains(obstacle,point))) {
        throw new Error('Food must be inside the arena and outside obstacles');
      }
    }
  }
  const bots = readBots(v,obstacles,[spawn,...(traceSpawn ? [traceSpawn] : [])],allowLegacyRotation);
  // Construct the interchange shape explicitly so imported extras cannot ride along.
  return {
    schemaVersion: 1,
    name: v.name,
    ...(description && {description}),
    countdown,
    startingScore,
    latencyMs,
    speedMultiplier,
    ...(playerLayer!==undefined && {playerLayer}),
    ...(playerSpawnMode!==undefined && {playerSpawnMode}),
    arena: {width:v.arena.width,height:v.arena.height},
    spawn: {x:spawn.x,y:spawn.y,direction:spawn.direction},
    obstacles,
    ...(v.food === undefined ? {} : {food: v.food.map((point:Point)=>({x:point.x,y:point.y}))}),
    ...(v.mode === undefined ? {} : {mode}),
    ...(mode === 'tracer' ? {trace: v.trace.map(({x,y}:Point)=>({x,y})),traceDifficulty} : {}),
    ...(hotspots!==undefined && {hotspots}),
    ...(bots.length ? {bots} : {}),
    goal: (mode === 'navigation' || mode === 'tracer') && v.goal
      ? {x:v.goal.x,y:v.goal.y,width:v.goal.width,height:v.goal.height}
      : null
  };
}

function readBots(v:Record<string,unknown>,obstacles:Obstacle[],playerSpawns:Point[],fromStorage:boolean):BotDefinition[] {
  const arena = v.arena as RoomDefinition['arena'];
  const legacy = v.bots===undefined;
  const raw = legacy ? v.passiveTargets ?? (v.passiveTarget===undefined ? [] : [v.passiveTarget]) : v.bots;
  if (!Array.isArray(raw) || raw.length>maxBots) throw new Error(`A map can contain up to ${maxBots} bots.`);
  const ids = new Set<string>();
  const spawns = new Set(playerSpawns.map(({x,y})=>`${x},${y}`));
  // Keep maps from older libraries and backups readable after retiring this bot.
  const supported = fromStorage ? raw.filter(item=>item?.type!=='defensive-looper') : raw;
  return supported.map((item,index)=>{
    const label = `Bot ${index+1}`;
    if (!item || typeof item!=='object') throw new Error(`${label}: invalid definition.`);
    const patrol = legacy ? item.loop : item.patrol;
    if (legacy || patrol!==undefined) rect(patrol,`${label} patrol`,arena);
    const bot = legacy ? {id:`target-${index+1}`,type:'passive-heuristic',x:patrol.x,y:patrol.y,
      direction:'right',spawnMode:'fixed',respawnDelay:defaultBotRespawnDelay,startingScore:item.startingScore} : item;
    const {id,type,x,y,direction,spawnMode,respawnDelay=defaultBotRespawnDelay}=bot;
    if (typeof id!=='string' || !id.trim() || id==='player' || ids.has(id)) throw new Error(`${label}: bot ID must be unique.`);
    if (typeof type!=='string' || !Object.hasOwn(botTypeNames,type) || !directions.includes(direction)) throw new Error(`${label}: invalid model or starting direction.`);
    if (spawnMode!=='fixed' && spawnMode!=='random') throw new Error(`${label}: spawn mode must be fixed or random.`);
    if (!finite(respawnDelay) || respawnDelay<0) throw new Error(`${label}: respawn delay must be nonnegative seconds.`);
    const point={x,y};
    const position=`${x},${y}`;
    if (!finite(x) || !finite(y) || !insideArena(point,arena) || spawns.has(position) ||
        obstacles.some(wall=>obstacleContains(wall,point))) {
      throw new Error(`${label}: spawn must be clear, inside the arena, and separate from other spawns.`);
    }
    ids.add(id);
    spawns.add(position);
    return {id,type,x,y,direction,spawnMode,respawnDelay,startingScore:validateStartingScore(bot.startingScore),
      ...(patrol && {patrol:{x:patrol.x,y:patrol.y,width:patrol.width,height:patrol.height}})};
  });
}
// Trainer input limit in points, independent of the profile’s growth curve.
export const maxStartingScore = 100_000;

export function validateCountdown(countdown:unknown = 0):number {
  if (!finite(countdown) || countdown < 0) throw new Error('Countdown must be a nonnegative number of seconds.');
  return countdown;
}

export function validateStartingScore(startingScore:unknown = 0):number {
  if (!finite(startingScore) || startingScore < 0 || startingScore > maxStartingScore) {
    throw new Error(`Starting score must be 0–${maxStartingScore.toLocaleString('en-US')} points`);
  }
  return startingScore;
}

export const maxLatencyMs = 1000;

export function validateLatency(latencyMs: unknown = 0):number {
  if (!finite(latencyMs) || latencyMs < 0 || latencyMs > maxLatencyMs) {
    throw new Error(`Latency must be 0–${maxLatencyMs} ms`);
  }
  return latencyMs;
}
export function validateSpeedMultiplier(value:unknown = 1):number {
  if (!finite(value) || value <= 0 || !Number.isFinite(value*10)) {
    throw new Error('Speed multiplier must be a positive number.');
  }
  return value;
}

export function roomJSON(room: RoomDefinition): string { return JSON.stringify(room,null,2)+'\n'; }
