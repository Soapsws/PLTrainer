import { contains, directionBetween, hotspotBounds, insideArena, isHexColor, maxBots, maxHotspots, modeFor, timingBounds, vector, type BotDefinition, type Hotspot, type Obstacle, type Point, type Rect, type RoomDefinition } from '../domain/model.ts';
import { obstacleColor } from '../rendering/colors.ts';
import { cardinalRotation, fitObstacle, obstacleBounds, obstacleContains, obstacleCorners, obstacleEpsilon, rectCenter, rotateAround, rotateOffset } from '../domain/obstacles.ts';
import { minSnakeThickness, maxSnakeThickness } from '../physics/snake-size.ts';
import { segmentRectFraction } from '../physics/geometry.ts';
import { setHotspotRepeat, setHotspotTiming } from './hotspot-fields.ts';

type SpawnObject = {kind:'spawn'; value:RoomDefinition['spawn']; trace?:Point[]; endBox?:Rect};
export type MapObject = {kind:'wall'; value:Obstacle} | {kind:'hotspot'; value:Hotspot} | {kind:'goal'; value:Rect} | {kind:'bot'; value:BotDefinition} | SpawnObject;
export const objectKey = (object:MapObject) => object.kind==='goal' || object.kind==='spawn'
  ? object.kind : `${object.kind}:${object.value.id}`;

export function spawnObjectFor(room:RoomDefinition):SpawnObject {
  const trace = modeFor(room)==='tracer' && room.trace?.length ? room.trace : undefined;
  if (!trace) return {kind:'spawn',value:room.spawn};
  return {kind:'spawn',value:{...trace[0],direction:trace.length>1 ? directionBetween(trace[0],trace[1]) : room.spawn.direction},
    trace,endBox:room.goal ?? undefined};
}

export function mapObjects(room:RoomDefinition):MapObject[] {
  const mode = modeFor(room);
  return [
    ...room.obstacles.map(value=>({kind:'wall',value} as const)),
    ...(mode==='survival' ? room.hotspots ?? [] : []).map(value=>({kind:'hotspot',value} as const)),
    ...(mode==='navigation' && room.goal ? [{kind:'goal',value:room.goal} as const] : []),
    ...(room.bots ?? []).map(value=>({kind:'bot',value} as const)),
    spawnObjectFor(room),
  ];
}

export function selectionRect(a:Point,b:Point):Rect {
  return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(a.x-b.x),height:Math.abs(a.y-b.y)};
}

export function objectOutline(object:MapObject):Point[] {
  if (object.kind==='spawn' || object.kind==='bot') return [object.value];
  return obstacleCorners(object.kind==='hotspot' ? hotspotBounds(object.value) : object.value);
}

export function objectsInBox(objects:MapObject[],box:Rect) {
  return objects.filter(object=>{
    if (object.kind==='spawn' || object.kind==='bot') return contains(box,object.value);
    const outline = objectOutline(object);
    return outline.some((point,i)=>segmentRectFraction(point,outline[(i+1)%outline.length],box)!==null) ||
      (object.kind==='wall' ? obstacleContains(object.value,box,true)
        : contains(object.kind==='hotspot' ? hotspotBounds(object.value) : object.value,box));
  });
}

function enclosingRect(bounds:Rect[]):Rect {
  const x = Math.min(...bounds.map(box=>box.x)), y = Math.min(...bounds.map(box=>box.y));
  return {x,y,width:Math.max(...bounds.map(box=>box.x+box.width))-x,height:Math.max(...bounds.map(box=>box.y+box.height))-y};
}

export function selectionBounds(objects:MapObject[], centerInset?:number):Rect {
  return enclosingRect(objects.map(object=>{
    if (object.kind==='wall') return obstacleBounds(object.value);
    if (object.kind==='goal') return object.value;
    if (object.kind==='spawn' || object.kind==='bot') return hotspotBounds({...object.value,radius:centerInset ?? 0});
    return centerInset===undefined ? hotspotBounds(object.value) : hotspotBounds({...object.value,radius:centerInset});
  }));
}

export function translateObjects(objects:MapObject[],delta:Point,arena:RoomDefinition['arena']):MapObject[] {
  // Centers and trace vertices must stay strictly inside the arena.
  const inset = Math.min(.000001,arena.width/4,arena.height/4);
  const bounds = enclosingRect(objects.flatMap(object=>object.kind==='spawn'
    ? [...(object.trace ?? [object.value]).map(point=>hotspotBounds({...point,radius:inset})),
      ...(object.endBox ? [object.endBox] : [])]
    : [selectionBounds([object],inset)]));
  const shift = (distance:number,origin:number,size:number,limit:number) =>
    size>limit ? 0 : Math.max(-origin,Math.min(limit-origin-size,distance));
  const dx = shift(delta.x,bounds.x,bounds.width,arena.width), dy = shift(delta.y,bounds.y,bounds.height,arena.height);
  const move = <T extends Point>(point:T):T=>({...point,x:point.x+dx,y:point.y+dy});
  return objects.map(object=>object.kind==='spawn' ? {...object,value:move(object.value),
    trace:object.trace?.map(move),endBox:object.endBox && move(object.endBox)}
    : {...object,value:move(object.value)} as MapObject);
}

export function updateObjects(room:RoomDefinition,objects:MapObject[]) {
  const walls = new Map(objects.filter(object=>object.kind==='wall').map(({value})=>[value.id,value]));
  const hotspots = new Map(objects.filter(object=>object.kind==='hotspot').map(({value})=>[value.id,value]));
  const bots = new Map(objects.filter(object=>object.kind==='bot').map(({value})=>[value.id,value]));
  if (room.bots) room.bots = room.bots.map(bot=>bots.get(bot.id) ?? bot);
  room.obstacles = room.obstacles.map(wall=>walls.get(wall.id) ?? wall);
  if (room.hotspots) room.hotspots = room.hotspots.map(spot=>hotspots.get(spot.id) ?? spot);
  room.goal = objects.find(object=>object.kind==='goal')?.value ?? room.goal;
  const spawn = objects.find(object=>object.kind==='spawn');
  if (spawn?.trace) {
    room.trace = spawn.trace;
    if (spawn.endBox) room.goal = spawn.endBox;
  } else if (spawn) room.spawn = spawn.value;
}

export function removeObjects(room:RoomDefinition,keys:Set<string>) {
  room.obstacles = room.obstacles.filter(wall=>!keys.has(`wall:${wall.id}`));
  if (room.hotspots) room.hotspots = room.hotspots.filter(spot=>!keys.has(`hotspot:${spot.id}`));
  if (room.bots) room.bots = room.bots.filter(bot=>!keys.has(`bot:${bot.id}`));
  if (keys.has('goal')) room.goal = null;
}

export function objectsClearSpawn(room:RoomDefinition,objects:MapObject[],copying=false) {
  const spawn = objects.find(object=>object.kind==='spawn');
  const walls = objects.filter(object=>object.kind==='wall').map(({value})=>value);
  const bots = objects.filter(object=>object.kind==='bot').map(({value})=>value);
  const movedWalls = new Set(walls.map(wall=>wall.id));
  const movedBots = new Set(bots.map(bot=>bot.id));
  const player = spawn && !spawn.trace ? spawn.value : room.spawn;
  const traceStart = spawn?.trace?.[0] ?? room.trace?.[0];
  const playerSpawns = [player,...(traceStart ? [traceStart] : [])];
  const botSpawns = [...bots,...(room.bots ?? []).filter(bot=>copying || !movedBots.has(bot.id))];
  const occupied = new Set(playerSpawns.map(({x,y})=>`${x},${y}`));
  for (const bot of botSpawns) {
    const position = `${bot.x},${bot.y}`;
    if (!insideArena(bot,room.arena) || occupied.has(position)) return false;
    occupied.add(position);
  }
  const existingWalls = room.obstacles.filter(wall=>copying || !movedWalls.has(wall.id));
  return walls.every(wall=>[...playerSpawns,...botSpawns].every(point=>!obstacleContains(wall,point))) &&
    [...(spawn ? playerSpawns : []),...bots].every(point=>existingWalls.every(wall=>!obstacleContains(wall,point)));
}

export function snappedRotation(pivot:Point,start:Point,current:Point,initialAngle=0) {
  const angle = (point:Point) => Math.atan2(point.y-pivot.y,point.x-pivot.x);
  const degrees = (angle(current)-angle(start))*180/Math.PI+initialAngle;
  const turn = Math.round(degrees/90)*90-initialAngle;
  return ((turn%360)+360)%360;
}

export function rotateObjects(room:RoomDefinition,objects:MapObject[],pivot:Point,degrees:number):MapObject[]|null {
  if (!(degrees%360)) return objects;
  const turnBox = (box:Rect):Rect=>{
    const center = rotateAround(pivot,rectCenter(box),degrees);
    const swap = Math.abs(degrees%180)===90;
    const width = swap ? box.height : box.width, height = swap ? box.width : box.height;
    return {x:center.x-width/2,y:center.y-height/2,width,height};
  };
  const rotated = objects.map((object):MapObject=>{
    if (object.kind==='spawn') {
      const heading = rotateOffset(vector[object.value.direction],degrees);
      return {...object,value:{...rotateAround(pivot,object.value,degrees),direction:directionBetween({x:0,y:0},heading)},
        trace:object.trace?.map(point=>rotateAround(pivot,point,degrees)),endBox:object.endBox && turnBox(object.endBox)};
    }
    if (object.kind==='bot') {
      const heading = rotateOffset(vector[object.value.direction],degrees);
      return {...object,value:{...object.value,...rotateAround(pivot,object.value,degrees),direction:directionBetween({x:0,y:0},heading)}};
    }
    if (object.kind==='hotspot') {
      return {...object,value:{...object.value,...rotateAround(pivot,object.value,degrees)}};
    }
    if (object.kind==='wall') {
      const center = rotateAround(pivot,rectCenter(object.value),degrees);
      const rotation = cardinalRotation((object.value.rotation ?? 0)+degrees);
      return {...object,value:{...object.value,x:center.x-object.value.width/2,y:center.y-object.value.height/2,rotation}};
    }
    return {...object,value:turnBox(object.value)};
  });
  const fits = rotated.every(object=>{
    if (object.kind==='hotspot' || object.kind==='bot') return insideArena(object.value,room.arena);
    if (object.kind==='spawn') return (object.trace ?? [object.value]).every(point=>insideArena(point,room.arena)) &&
      (!object.endBox || (object.endBox.x>=0 && object.endBox.y>=0 &&
        object.endBox.x+object.endBox.width<=room.arena.width && object.endBox.y+object.endBox.height<=room.arena.height));
    const bounds = obstacleBounds(object.value);
    const tolerance = object.kind==='wall' ? obstacleEpsilon : 0;
    return bounds.x>=-tolerance && bounds.y>=-tolerance &&
      bounds.x+bounds.width<=room.arena.width+tolerance && bounds.y+bounds.height<=room.arena.height+tolerance;
  });
  return fits && objectsClearSpawn(room,rotated) ? rotated : null;
}

export function placeObjects(room:RoomDefinition,objects:MapObject[],point:Point):MapObject[]|null {
  if (!objects.length || objects.some(object=>object.kind==='spawn')) return null;
  const walls = objects.filter(object=>object.kind==='wall');
  const hotspots = objects.filter(object=>object.kind==='hotspot');
  const bots = objects.filter(object=>object.kind==='bot');
  if ((room.bots?.length ?? 0)+bots.length>maxBots || room.obstacles.length+walls.length>500 || (room.hotspots?.length ?? 0)+hotspots.length>maxHotspots ||
      (hotspots.length && modeFor(room)!=='survival') ||
      (objects.some(object=>object.kind==='goal') && (room.goal || modeFor(room)!=='navigation'))) return null;
  const bounds = selectionBounds(objects,0);
  if (bounds.width>room.arena.width || bounds.height>room.arena.height) return null;
  const placed = translateObjects(objects,{x:point.x-bounds.x-bounds.width/2,y:point.y-bounds.y-bounds.height/2},room.arena);
  if (!objectsClearSpawn(room,placed,true) || placed.some(object=>object.kind==='wall' &&
      room.food?.some(point=>obstacleContains(object.value,point)))) return null;
  return placed;
}

const wallFields = ['width','height','boostable'] as const;
export const objectColorFields = ['color','borderColor','tracerColor'] as const;
export type ObjectColorField = typeof objectColorFields[number];
export const isObjectColorField = (key:ObjectField):key is ObjectColorField => objectColorFields.some(field=>field===key);
const hotspotFields = ['radius','startMin','startMax','warningMin','warningMax','activeMin','activeMax','repeat','repeatMin','repeatMax'] as const;
export type ObjectField = typeof wallFields[number] | typeof hotspotFields[number] | ObjectColorField;
export type ObjectFieldValue = number|boolean|string;

export function objectFields(object:MapObject):readonly ObjectField[] {
  if (object.kind==='spawn' || object.kind==='bot') return [];
  if (object.kind==='wall') return [...wallFields,'color',object.value.kind==='snake-segment' ? 'tracerColor' : 'borderColor'];
  if (object.kind==='goal') return ['width','height'];
  return object.value.repeat===undefined ? hotspotFields.slice(0,-2) : hotspotFields;
}

export function sharedObjectFields(objects:MapObject[]) {
  if (!objects.length) return [];
  const isSegment = (object:MapObject) => object.kind==='wall' && object.value.kind==='snake-segment';
  const mixedThickness = objects.some(isSegment) && !objects.every(isSegment);
  return objectFields(objects[0]).filter(key=>objects.every(object=>objectFields(object).includes(key)) &&
    // A snake segment's height controls body thickness, a different property from wall height.
    (key!=='height' || !mixedThickness));
}

function timingField(key:ObjectField) {
  return [key.slice(0,-3) as 'start'|'warning'|'active'|'repeat',key.endsWith('Min') ? 'min' : 'max'] as const;
}

export function objectFieldValue(object:MapObject,key:ObjectField):ObjectFieldValue {
  if (object.kind==='wall' && isObjectColorField(key)) return obstacleColor(object.value,key);
  if (object.kind==='hotspot') {
    if (key==='radius') return object.value.radius;
    if (key==='repeat') return object.value.repeat!==undefined;
    const [timing,bound] = timingField(key);
    return timingBounds(object.value[timing]!)[bound];
  }
  if (object.kind!=='spawn' && object.kind!=='bot' && (key==='width' || key==='height')) return object.value[key];
  if (object.kind==='wall' && key==='boostable') return object.value.boostable;
  return 0;
}

export function editObjectField(object:MapObject,key:ObjectField,value:ObjectFieldValue,arena:RoomDefinition['arena']):MapObject|null {
  if (object.kind==='spawn' || object.kind==='bot') return null;
  if (!objectFields(object).includes(key)) return null;
  if (object.kind==='wall' && isObjectColorField(key)) {
    return isHexColor(value) ? {...object,value:{...object.value,[key]:value}} : null;
  }
  if (object.kind==='wall' && key==='boostable') return {...object,value:{...object.value,boostable:Boolean(value)}};
  if (object.kind==='hotspot' && key==='repeat') {
    const spot = {...object.value};
    setHotspotRepeat(spot,Boolean(value));
    return {...object,value:spot};
  }
  if (typeof value!=='number' || !Number.isFinite(value)) return null;
  if (object.kind==='hotspot') {
    const spot = {...object.value};
    if (key==='radius') {
      if (value<=0 || value>1000) return null;
      return {...object,value:{...spot,radius:value}};
    }
    const [timing,bound] = timingField(key);
    setHotspotTiming(spot,timing,bound,value);
    return {...object,value:spot};
  }
  if (key!=='width' && key!=='height' || value<=0) return null;
  const rect = object.value;
  const segment = object.kind==='wall' && object.value.kind==='snake-segment' && key==='height';
  const next = segment ? Math.max(minSnakeThickness,Math.min(maxSnakeThickness,value)) : value;
  const fitted = fitObstacle({...rect,[key]:next,...(segment ? {y:rect.y+(rect.height-next)/2} : {})},arena);
  return fitted && {...object,value:fitted} as MapObject;
}
