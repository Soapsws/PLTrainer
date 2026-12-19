import assert from 'node:assert/strict';
import test from 'node:test';
import { newRoom, timingBounds, validateRoom } from '../domain/model.ts';
import { editObjectField, mapObjects, objectKey, objectsClearSpawn, objectsInBox, placeObjects, removeObjects, rotateObjects, selectionBounds, sharedObjectFields, snappedRotation, spawnObjectFor, translateObjects, updateObjects } from './object-selection.ts';

test('a mixed selection moves as a unit and deletes only selected objects', () => {
  const room = {...newRoom(), mode:'survival' as const, hotspots:[{id:'spot',x:30,y:10,radius:2,start:3,warning:2,active:1,repeat:7}]};
  const [wall,other,spot] = mapObjects(room);
  const selected = [wall,spot];
  assert.deepEqual(sharedObjectFields(selected),[]);
  const moved = translateObjects(selected,{x:100,y:2},room.arena);
  assert.equal(moved[1].value.x-moved[0].value.x,16);
  assert.ok(moved[1].value.x<room.arena.width);
  assert.equal(moved[1].value.y,12);
  updateObjects(room,moved);
  assert.deepEqual(room.obstacles[1],other.value);
  removeObjects(room,new Set(selected.map(objectKey)));
  assert.deepEqual(room.obstacles,[other.value]);
  assert.deepEqual(room.hotspots,[]);
});

test('selection boxes use rotated object geometry and shared fields respect thickness', () => {
  const room = newRoom();
  room.obstacles[0] = {...room.obstacles[0],rotation:45};
  room.obstacles[1] = {...room.obstacles[1],kind:'snake-segment',height:.1};
  const [wall,segment] = mapObjects(room);
  const bounds = selectionBounds([wall]);
  assert.deepEqual(objectsInBox([wall],{x:bounds.x,y:bounds.y,width:.1,height:.1}),[]);
  assert.deepEqual(objectsInBox([wall,segment],bounds),[wall]);
  assert.deepEqual(sharedObjectFields([wall,segment]),['width','boostable','color']);
});

test('rotation snaps to quarter-turns, including a wall with an existing off-axis angle', () => {
  const pivot = {x:0,y:0}, start = {x:0,y:-1};
  assert.equal(snappedRotation(pivot,start,{x:.5,y:-1}),0);
  assert.equal(snappedRotation(pivot,start,{x:1,y:-.5}),90);
  assert.equal(snappedRotation(pivot,start,{x:-1,y:0}),270);
  assert.equal(snappedRotation(pivot,start,{x:.3,y:-1},70),20);
});

test('a mixed group rotates rigidly and a blocked turn leaves the whole group alone', () => {
  const room = {...newRoom(),mode:'navigation' as const,goal:{x:20,y:10,width:3,height:2}};
  const [wall,,goal] = mapObjects(room);
  const pivot = {x:20,y:12};
  const turned = rotateObjects(room,[wall,goal],pivot,90);
  assert.deepEqual(turned?.[0].value,{...wall.value,x:20,y:0,rotation:90});
  assert.deepEqual(turned?.[1].value,{x:20,y:12,width:2,height:3});
  assert.equal(rotateObjects(room,[wall,goal],{x:0,y:0},90),null);
});

test('group paste preserves offsets and refuses duplicate Navigation goals', () => {
  const room = {...newRoom(),mode:'navigation' as const,goal:{x:32,y:5,width:2,height:2}};
  const [wall,other,goal] = mapObjects(room);
  const copy = placeObjects(room,[wall,other],{x:23,y:12});
  assert.ok(copy);
  assert.equal(copy[1].value.x-copy[0].value.x,other.value.x-wall.value.x);
  assert.equal(placeObjects(room,[wall,goal],{x:23,y:12}),null);
});

test('editing a shared hotspot bound preserves the other bounds until explicitly edited', () => {
  const room = {...newRoom(),mode:'survival' as const,hotspots:[{id:'spot',x:30,y:10,radius:2,start:3,warning:2,active:1,repeat:7}]};
  const spot = mapObjects(room).find(object=>object.kind==='hotspot')!;
  const changed = editObjectField(spot,'warningMin',7.25,room.arena);
  assert.ok(changed);
  updateObjects(room,[changed]);
  assert.deepEqual(timingBounds(room.hotspots[0].warning),{min:7.25,max:2});
  assert.equal(room.hotspots[0].repeat,7);
  assert.throws(()=>validateRoom(room),/maximum must be at least its minimum/);
  updateObjects(room,[editObjectField(changed,'warningMax',8.25,room.arena)!]);
  assert.equal(validateRoom(room).hotspots![0].repeat,7);
  const current = mapObjects(room).find(object=>object.kind==='hotspot')!;
  const repeatMin = editObjectField(current,'repeatMin',.6,room.arena)!;
  updateObjects(room,[editObjectField(repeatMin,'repeatMax',1,room.arena)!]);
  assert.deepEqual(timingBounds(validateRoom(room).hotspots![0].repeat!),{min:.6,max:1});
});

test('a drag box selects the spawn, which moves and rotates with a wall while retaining its direction on translation',()=>{
  const room = newRoom();
  const spawn = spawnObjectFor(room);
  const selection = objectsInBox(mapObjects(room),{x:4,y:3,width:15,height:16});
  assert.deepEqual(selection.map(objectKey),['wall:obstacle-1','spawn']);
  const moved = translateObjects(selection,{x:1,y:2},room.arena);
  assert.ok(objectsClearSpawn(room,moved));
  updateObjects(room,moved);
  assert.deepEqual(room.spawn,{x:6,y:16,direction:'right'});
  const turned = rotateObjects(room,moved,{x:13,y:13},90);
  assert.ok(turned);
  updateObjects(room,turned);
  assert.deepEqual(room.spawn,{x:10,y:6,direction:'down'});
  assert.equal(room.obstacles[0].rotation,90);
  assert.equal(placeObjects(room,[spawn],{x:10,y:10}),null);
  removeObjects(room,new Set(['spawn']));
  assert.equal(room.spawn.direction,'down');
  assert.equal(objectsClearSpawn(room,[{kind:'spawn',value:{x:26,y:12,direction:'right'}}]),false);
});

test('a Tracer spawn carries its route and explicit end box in a group transform',()=>{
  const room = validateRoom({...newRoom(),obstacles:[],mode:'tracer',
    trace:[{x:5,y:5},{x:9,y:5},{x:9,y:8}],goal:{x:8,y:8,width:2,height:1}});
  const spawn = spawnObjectFor(room);
  const move = translateObjects([spawn],{x:2,y:1},room.arena);
  updateObjects(room,move);
  const turned = rotateObjects(room,move,{x:7,y:6},90);
  assert.ok(turned);
  updateObjects(room,turned);
  assert.deepEqual(room.trace,[{x:7,y:6},{x:7,y:10},{x:4,y:10}]);
  assert.deepEqual(room.goal,{x:3,y:9,width:1,height:2});
  assert.equal(spawnObjectFor(room).value.direction,'down');
  assert.deepEqual(room.spawn,newRoom().spawn);
  assert.doesNotThrow(()=>validateRoom(room));
});
