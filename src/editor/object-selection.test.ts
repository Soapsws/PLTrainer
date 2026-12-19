import assert from 'node:assert/strict';
import test from 'node:test';
import { newRoom, timingBounds, validateRoom } from '../domain/model.ts';
import { editObjectField, mapObjects, objectKey, objectsInBox, placeObjects, removeObjects, rotateObjects, selectionBounds, sharedObjectFields, snappedRotation, translateObjects, updateObjects } from './object-selection.ts';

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
  const spot = mapObjects(room).at(-1)!;
  const changed = editObjectField(spot,'warningMin',7.25,room.arena);
  assert.ok(changed);
  updateObjects(room,[changed]);
  assert.deepEqual(timingBounds(room.hotspots[0].warning),{min:7.25,max:2});
  assert.equal(room.hotspots[0].repeat,7);
  assert.throws(()=>validateRoom(room),/maximum must be at least its minimum/);
  updateObjects(room,[editObjectField(changed,'warningMax',8.25,room.arena)!]);
  assert.equal(room.hotspots[0].repeat,7);
  assert.throws(()=>validateRoom(room),/time between spawns must be at least 9.25/);
  const current = mapObjects(room).at(-1)!;
  const repeatMin = editObjectField(current,'repeatMin',9.25,room.arena)!;
  updateObjects(room,[editObjectField(repeatMin,'repeatMax',9.5,room.arena)!]);
  assert.deepEqual(timingBounds(validateRoom(room).hotspots![0].repeat!),{min:9.25,max:9.5});
});
