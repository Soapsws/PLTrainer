import { contains, hotspotBounds, insideArena, isHexColor, maxHotspots, modeFor, timingBounds, type Hotspot, type Obstacle, type Point, type Rect, type RoomDefinition } from '../domain/model.ts';
import { obstacleColor } from '../rendering/colors.ts';
import { cardinalRotation, fitObstacle, obstacleBounds, obstacleContains, obstacleCorners, obstacleEpsilon, rectCenter, rotateAround } from '../domain/obstacles.ts';
import { minSnakeThickness, maxSnakeThickness } from '../physics/snake-size.ts';
import { segmentRectFraction } from '../physics/geometry.ts';

export type MapObject = {kind:'wall'; value:Obstacle} | {kind:'hotspot'; value:Hotspot} | {kind:'goal'; value:Rect};
export const objectKey = (object:MapObject) => object.kind==='goal' ? 'goal' : `${object.kind}:${object.value.id}`;

export function mapObjects(room:RoomDefinition):MapObject[] {
  const mode = modeFor(room);
  return [
    ...room.obstacles.map(value=>({kind:'wall',value} as const)),
    ...(mode==='survival' ? room.hotspots ?? [] : []).map(value=>({kind:'hotspot',value} as const)),
    ...(mode==='navigation' && room.goal ? [{kind:'goal',value:room.goal} as const] : []),
  ];
}

export function selectionRect(a:Point,b:Point):Rect {
  return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(a.x-b.x),height:Math.abs(a.y-b.y)};
}

export function objectOutline(object:MapObject):Point[] {
  return obstacleCorners(object.kind==='hotspot' ? hotspotBounds(object.value) : object.value);
}

export function objectsInBox(objects:MapObject[],box:Rect) {
  return objects.filter(object=>{
    const outline = objectOutline(object);
    return outline.some((point,i)=>segmentRectFraction(point,outline[(i+1)%outline.length],box)!==null) ||
      (object.kind==='wall' ? obstacleContains(object.value,box,true)
        : contains(object.kind==='hotspot' ? hotspotBounds(object.value) : object.value,box));
  });
}

export function selectionBounds(objects:MapObject[], centerInset?:number):Rect {
  const bounds = objects.map(object=>{
    if (object.kind==='wall') return obstacleBounds(object.value);
    if (object.kind==='goal') return object.value;
    return centerInset===undefined ? hotspotBounds(object.value) : hotspotBounds({...object.value,radius:centerInset});
  });
  const x = Math.min(...bounds.map(box=>box.x)), y = Math.min(...bounds.map(box=>box.y));
  return {x,y,width:Math.max(...bounds.map(box=>box.x+box.width))-x,height:Math.max(...bounds.map(box=>box.y+box.height))-y};
}

export function translateObjects(objects:MapObject[],delta:Point,arena:RoomDefinition['arena']):MapObject[] {
  // Hotspot centers must be strictly inside the arena. Their warning area can extend past an edge.
  const bounds = selectionBounds(objects,Math.min(.000001,arena.width/4,arena.height/4));
  const shift = (distance:number,origin:number,size:number,limit:number) =>
    size>limit ? 0 : Math.max(-origin,Math.min(limit-origin-size,distance));
  const dx = shift(delta.x,bounds.x,bounds.width,arena.width), dy = shift(delta.y,bounds.y,bounds.height,arena.height);
  return objects.map(object=>({...object,value:{...object.value,x:object.value.x+dx,y:object.value.y+dy}} as MapObject));
}

export function updateObjects(room:RoomDefinition,objects:MapObject[]) {
  const walls = new Map(objects.filter(object=>object.kind==='wall').map(({value})=>[value.id,value]));
  const hotspots = new Map(objects.filter(object=>object.kind==='hotspot').map(({value})=>[value.id,value]));
  room.obstacles = room.obstacles.map(wall=>walls.get(wall.id) ?? wall);
  if (room.hotspots) room.hotspots = room.hotspots.map(spot=>hotspots.get(spot.id) ?? spot);
  room.goal = objects.find(object=>object.kind==='goal')?.value ?? room.goal;
}

export function removeObjects(room:RoomDefinition,keys:Set<string>) {
  room.obstacles = room.obstacles.filter(wall=>!keys.has(`wall:${wall.id}`));
  if (room.hotspots) room.hotspots = room.hotspots.filter(spot=>!keys.has(`hotspot:${spot.id}`));
  if (keys.has('goal')) room.goal = null;
}

export function objectsClearSpawn(room:RoomDefinition,objects:MapObject[]) {
  const points = [room.spawn,...(room.trace?.slice(0,1) ?? [])];
  return objects.every(object=>object.kind!=='wall' || points.every(point=>!obstacleContains(object.value,point)));
}

export function snappedRotation(pivot:Point,start:Point,current:Point,initialAngle=0) {
  const angle = (point:Point) => Math.atan2(point.y-pivot.y,point.x-pivot.x);
  const degrees = (angle(current)-angle(start))*180/Math.PI+initialAngle;
  const turn = Math.round(degrees/90)*90-initialAngle;
  return ((turn%360)+360)%360;
}

export function rotateObjects(room:RoomDefinition,objects:MapObject[],pivot:Point,degrees:number):MapObject[]|null {
  if (!(degrees%360)) return objects;
  const rotated = objects.map((object):MapObject=>{
    if (object.kind==='hotspot') {
      return {...object,value:{...object.value,...rotateAround(pivot,object.value,degrees)}};
    }
    const center = rotateAround(pivot,rectCenter(object.value),degrees);
    if (object.kind==='wall') {
      const rotation = cardinalRotation((object.value.rotation ?? 0)+degrees);
      return {...object,value:{...object.value,x:center.x-object.value.width/2,y:center.y-object.value.height/2,rotation}};
    }
    const swap = Math.abs(degrees%180)===90;
    const width = swap ? object.value.height : object.value.width;
    const height = swap ? object.value.width : object.value.height;
    return {...object,value:{x:center.x-width/2,y:center.y-height/2,width,height}};
  });
  const fits = rotated.every(object=>{
    if (object.kind==='hotspot') return insideArena(object.value,room.arena);
    const bounds = obstacleBounds(object.value);
    const tolerance = object.kind==='wall' ? obstacleEpsilon : 0;
    return bounds.x>=-tolerance && bounds.y>=-tolerance &&
      bounds.x+bounds.width<=room.arena.width+tolerance && bounds.y+bounds.height<=room.arena.height+tolerance;
  });
  return fits && objectsClearSpawn(room,rotated) ? rotated : null;
}

export function placeObjects(room:RoomDefinition,objects:MapObject[],point:Point):MapObject[]|null {
  const walls = objects.filter(object=>object.kind==='wall');
  const hotspots = objects.filter(object=>object.kind==='hotspot');
  if (room.obstacles.length+walls.length>500 || (room.hotspots?.length ?? 0)+hotspots.length>maxHotspots ||
      (hotspots.length && modeFor(room)!=='survival') ||
      (objects.some(object=>object.kind==='goal') && (room.goal || modeFor(room)!=='navigation'))) return null;
  const bounds = selectionBounds(objects,0);
  if (bounds.width>room.arena.width || bounds.height>room.arena.height) return null;
  const placed = translateObjects(objects,{x:point.x-bounds.x-bounds.width/2,y:point.y-bounds.y-bounds.height/2},room.arena);
  if (!objectsClearSpawn(room,placed) || placed.some(object=>object.kind==='wall' &&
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
  if (key==='width' || key==='height') return object.value[key];
  if (object.kind==='wall' && key==='boostable') return object.value.boostable;
  return 0;
}

export function editObjectField(object:MapObject,key:ObjectField,value:ObjectFieldValue,arena:RoomDefinition['arena']):MapObject|null {
  if (!objectFields(object).includes(key)) return null;
  if (object.kind==='wall' && isObjectColorField(key)) {
    return isHexColor(value) ? {...object,value:{...object.value,[key]:value}} : null;
  }
  if (object.kind==='wall' && key==='boostable') return {...object,value:{...object.value,boostable:Boolean(value)}};
  if (object.kind==='hotspot' && key==='repeat') {
    const spot = {...object.value};
    if (value) spot.repeat ??= Math.max(7,timingBounds(spot.warning).max+timingBounds(spot.active).max);
    else delete spot.repeat;
    return {...object,value:spot};
  }
  if (typeof value!=='number' || !Number.isFinite(value)) return null;
  if (object.kind==='hotspot') {
    if (key==='radius') return {...object,value:{...object.value,radius:Math.max(.05,Math.min(1000,value))}};
    const [timing,bound] = timingField(key);
    const bounds = timingBounds(object.value[timing]!);
    const minimum = timing==='start' ? 0 : timing==='repeat'
      ? timingBounds(object.value.warning).max+timingBounds(object.value.active).max : .05;
    const next = Math.max(minimum,value);
    const min = bound==='min' ? next : Math.min(bounds.min,next);
    const max = bound==='max' ? next : Math.max(bounds.max,min);
    const spot = {...object.value,[timing]:min===max ? min : {min,max}};
    if (spot.repeat!==undefined && (timing==='warning' || timing==='active')) {
      const cycle = timingBounds(spot.warning).max+timingBounds(spot.active).max;
      const repeat = timingBounds(spot.repeat);
      const min = Math.max(repeat.min,cycle), max = Math.max(repeat.max,min);
      spot.repeat = min===max ? min : {min,max};
    }
    return {...object,value:spot};
  }
  if (key!=='width' && key!=='height' || value<=0) return null;
  const rect = object.value;
  const segment = object.kind==='wall' && object.value.kind==='snake-segment' && key==='height';
  const next = segment ? Math.max(minSnakeThickness,Math.min(maxSnakeThickness,value)) : value;
  const fitted = fitObstacle({...rect,[key]:next,...(segment ? {y:rect.y+(rect.height-next)/2} : {})},arena);
  return fitted && {...object,value:fitted} as MapObject;
}
