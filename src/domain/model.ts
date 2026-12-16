import { referenceScoreForLength } from '../physics/reference.ts';
export type Direction = 'up' | 'down' | 'left' | 'right';
export type Point = { x: number; y: number };
export type Rect = Point & { width: number; height: number };
export type Obstacle = Rect & { id: string; boostable: boolean };
export type RoomDefinition = { schemaVersion: 1; name: string; arena: { width: number; height: number }; spawn: Point & { direction: Direction }; obstacles: Obstacle[]; goal: Rect | null; food?: Point[] };
export type RunConfig = { startingScore: number; latencyMs: number };
export type RoomLocalState = { config: RunConfig; lastDeath: Point | null };
export type StoredRoom = { id: string; definition: RoomDefinition; local: RoomLocalState };
export const defaultConfig: RunConfig = { startingScore: 0, latencyMs: 0 };
export const directions: Direction[] = ['up','down','left','right'];
export const vector: Record<Direction, Point> = {up:{x:0,y:-1},down:{x:0,y:1},left:{x:-1,y:0},right:{x:1,y:0}};
export function cloneRoom(room: RoomDefinition): RoomDefinition { return structuredClone(room); }
export function newRoom(name = 'Untitled room'): RoomDefinition { return {schemaVersion:1,name,arena:{width:40,height:28},spawn:{x:5,y:14,direction:'right'},obstacles:[{id:'obstacle-1',x:14,y:4,width:2,height:14,boostable:true},{id:'obstacle-2',x:25,y:10,width:3,height:13,boostable:false}],goal:{x:35,y:11,width:2,height:6}}; }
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
  if (!v.arena || !finite(v.arena.width) || !finite(v.arena.height) || v.arena.width <= 0 || v.arena.height <= 0 || v.arena.width > 1000 || v.arena.height > 1000) throw new Error('Arena dimensions must be between 0 and 1000');
  if (!v.spawn || !finite(v.spawn.x) || !finite(v.spawn.y) || !directions.includes(v.spawn.direction)) throw new Error('Spawn needs finite x/y and a cardinal direction');
  if (v.spawn.x <= 0 || v.spawn.y <= 0 || v.spawn.x >= v.arena.width || v.spawn.y >= v.arena.height) throw new Error('Spawn must be inside arena');
  if (!Array.isArray(v.obstacles) || v.obstacles.length > 500) throw new Error('Obstacles must be an array of at most 500');
  const ids = new Set<string>();
  v.obstacles.forEach((o:any,i:number)=> { rect(o,`Obstacle ${i+1}`,v.arena); const obstacle=o as Obstacle; if (typeof obstacle.id !== 'string' || !obstacle.id || ids.has(obstacle.id)) throw new Error(`Obstacle ${i+1}: id must be unique`); if (typeof obstacle.boostable !== 'boolean') throw new Error(`Obstacle ${i+1}: boostable must be boolean`); ids.add(obstacle.id); if (contains(obstacle,v.spawn)) throw new Error('Spawn overlaps an obstacle'); });
  if (v.goal !== null) rect(v.goal,'Goal',v.arena);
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
    arena: {width:v.arena.width,height:v.arena.height},
    spawn: {x:v.spawn.x,y:v.spawn.y,direction:v.spawn.direction},
    obstacles: v.obstacles.map((o:Obstacle)=>({id:o.id,x:o.x,y:o.y,width:o.width,height:o.height,boostable:o.boostable})),
    ...(v.food === undefined ? {} : {food: v.food.map((point:Point)=>({x:point.x,y:point.y}))}),
    goal: v.goal === null ? null : {x:v.goal.x,y:v.goal.y,width:v.goal.width,height:v.goal.height}
  };
}
export const maxStartingScore = referenceScoreForLength(200);

export function validateConfig(config: RunConfig): RunConfig {
  const {startingScore, latencyMs} = config;
  if (!finite(startingScore) || startingScore < 0 || startingScore > maxStartingScore) {
    throw new Error(`Starting score must be 0–${maxStartingScore} points`);
  }
  if (!finite(latencyMs) || latencyMs < 0 || latencyMs > 1000) {
    throw new Error('Latency must be 0–1000 ms');
  }
  return {startingScore, latencyMs};
}
export function roomJSON(room: RoomDefinition): string { return JSON.stringify(room,null,2)+'\n'; }
