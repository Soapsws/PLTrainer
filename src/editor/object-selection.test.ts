import assert from 'node:assert/strict';
import test from 'node:test';
import { newRoom, timingBounds, validateRoom } from '../domain/model.ts';
import { editObjectField, mapObjects, objectKey, objectsInBox, placeObjects, removeObjects, selectionBounds, sharedObjectFields, translateObjects, updateObjects } from './object-selection.ts';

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
  assert.deepEqual(sharedObjectFields([wall,segment]),['width','rotation','boostable']);
});

test('group paste preserves offsets and refuses duplicate Navigation goals', () => {
  const room = {...newRoom(),mode:'navigation' as const,goal:{x:32,y:5,width:2,height:2}};
  const [wall,other,goal] = mapObjects(room);
  const copy = placeObjects(room,[wall,other],{x:23,y:12});
  assert.ok(copy);
  assert.equal(copy[1].value.x-copy[0].value.x,other.value.x-wall.value.x);
  assert.equal(placeObjects(room,[wall,goal],{x:23,y:12}),null);
});

test('editing shared hotspot timing keeps the repeat range valid', () => {
  const room = {...newRoom(),mode:'survival' as const,hotspots:[{id:'spot',x:30,y:10,radius:2,start:3,warning:2,active:1,repeat:7}]};
  const spot = mapObjects(room).at(-1)!;
  const changed = editObjectField(spot,'warningMax',8,room.arena);
  assert.ok(changed);
  updateObjects(room,[changed]);
  assert.equal(timingBounds(validateRoom(room).hotspots![0].repeat!).min,9);
});
