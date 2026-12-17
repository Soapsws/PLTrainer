import type { Colors } from '../rendering/colors.ts';

export type Direction = 'up' | 'down' | 'left' | 'right';
export type Point = { x: number; y: number };
export type Rect = Point & { width: number; height: number };
export type Obstacle = Rect & { id: string; boostable: boolean };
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
export type Hotspot = Point & {
  id:string; radius:number; start:number; warning:number; active:number; repeat?:number;
};
export type RoomDefinition = { schemaVersion: 1; name: string; countdown?: number; startingScore?: number; latencyMs?: number; speedMultiplier?: number; arena: { width: number; height: number }; spawn: Point & { direction: Direction }; obstacles: Obstacle[]; goal: Rect | null; food?: Point[]; mode?:GameMode; trace?:Point[]; traceDifficulty?:TraceDifficulty; hotspots?:Hotspot[] };
export type PersonalBest =
  | {mode:'survival'; seconds:number}
  | {mode:'tracer'; accuracy:number}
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
function rect(v: any, label: string, arena: {width:number;height:number}): asserts v is Rect {
  if (!v || !finite(v.x) || !finite(v.y) || !finite(v.width) || !finite(v.height) || v.width <= 0 || v.height <= 0) throw new Error(`${label}: x/y must be finite and width/height positive`);
  if (v.x < 0 || v.y < 0 || v.x+v.width > arena.width || v.y+v.height > arena.height) throw new Error(`${label}: outside arena`);
}
export function validateRoom(value: unknown): RoomDefinition {
  const v = value as any;
  if (!v || typeof v !== 'object' || v.schemaVersion !== 1) throw new Error('Unsupported or missing schemaVersion (expected 1)');
  if (typeof v.name !== 'string' || !v.name.trim() || v.name.length > 80) throw new Error('Name must contain 1–80 characters');
  const countdown = v.countdown === undefined ? 0 : v.countdown;
  if (!finite(countdown) || countdown < 0) throw new Error('Countdown must be a nonnegative number of seconds.');
  const startingScore = validateStartingScore(v.startingScore);
  const latencyMs = validateLatency(v.latencyMs);
  const speedMultiplier = validateSpeedMultiplier(v.speedMultiplier);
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
  v.obstacles.forEach((o:any,i:number)=> { rect(o,`Obstacle ${i+1}`,v.arena); const obstacle=o as Obstacle; if (typeof obstacle.id !== 'string' || !obstacle.id || ids.has(obstacle.id)) throw new Error(`Obstacle ${i+1}: id must be unique`); if (typeof obstacle.boostable !== 'boolean') throw new Error(`Obstacle ${i+1}: boostable must be boolean`); ids.add(obstacle.id); if (contains(obstacle,spawn)) throw new Error('Spawn overlaps an obstacle'); });
  if (traceSpawn && v.obstacles.some((obstacle:Obstacle)=>contains(obstacle,traceSpawn))) {
    throw new Error('Trace start overlaps an obstacle');
  }
  if (mode === 'survival' && v.hotspots !== undefined) {
    if (!Array.isArray(v.hotspots) || v.hotspots.length > maxHotspots) throw new Error(`Use at most ${maxHotspots} hotspots.`);
    const hotspotIds = new Set<string>();
    for (const spot of v.hotspots) {
      if (!spot || typeof spot.id !== 'string' || !spot.id || hotspotIds.has(spot.id)) throw new Error('Hotspots need unique IDs.');
      hotspotIds.add(spot.id);
      if (!finite(spot.x) || !finite(spot.y) || !insideArena(spot,v.arena) ||
          !finite(spot.radius) || spot.radius <= 0 || spot.radius > 1000) {
        throw new Error('Hotspots need a center inside the arena and a positive radius.');
      }
      if (!finite(spot.start) || spot.start < 0 || !finite(spot.warning) || spot.warning < .05 ||
          !finite(spot.active) || spot.active < .05 || !finite(spot.start + spot.warning + spot.active) ||
          (spot.repeat !== undefined && (!finite(spot.repeat) || spot.repeat < spot.warning + spot.active))) {
        throw new Error('Hotspots need a nonnegative start, warning and active times of at least 0.05 s, and a repeat interval at least as long as both phases.');
      }
    }
  }

  if (v.food !== undefined) {
    if (!Array.isArray(v.food) || v.food.length > 500) throw new Error('Food must be an array of at most 500 points');
    for (const point of v.food) {
      if (!point || !finite(point.x) || !finite(point.y) || point.x <= 0 || point.y <= 0 ||
          point.x >= v.arena.width || point.y >= v.arena.height ||
          v.obstacles.some((obstacle:Obstacle)=>contains(obstacle,point))) {
        throw new Error('Food must be inside the arena and outside obstacles');
      }
    }
  }
  // Construct the interchange shape explicitly so imported extras cannot ride along.
  return {
    schemaVersion: 1,
    name: v.name,
    countdown,
    startingScore,
    latencyMs,
    speedMultiplier,
    arena: {width:v.arena.width,height:v.arena.height},
    spawn: {x:spawn.x,y:spawn.y,direction:spawn.direction},
    obstacles: v.obstacles.map((o:Obstacle)=>({id:o.id,x:o.x,y:o.y,width:o.width,height:o.height,boostable:o.boostable})),
    ...(v.food === undefined ? {} : {food: v.food.map((point:Point)=>({x:point.x,y:point.y}))}),
    ...(v.mode === undefined ? {} : {mode}),
    ...(mode === 'tracer' ? {trace: v.trace.map(({x,y}:Point)=>({x,y})),traceDifficulty} : {}),
    ...(mode !== 'survival' || v.hotspots === undefined ? {} : {hotspots: v.hotspots.map(({id,x,y,radius,start,warning,active,repeat}:Hotspot)=>
      ({id,x,y,radius,start,warning,active,...(repeat === undefined ? {} : {repeat})}))}),
    goal: (mode === 'navigation' || mode === 'tracer') && v.goal
      ? {x:v.goal.x,y:v.goal.y,width:v.goal.width,height:v.goal.height}
      : null
  };
}
// Trainer input limit in points, independent of the profile’s growth curve.
export const maxStartingScore = 6600;

export function validateStartingScore(startingScore:unknown = 0):number {
  if (!finite(startingScore) || startingScore < 0 || startingScore > maxStartingScore) {
    throw new Error(`Starting score must be 0–${maxStartingScore} points`);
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
