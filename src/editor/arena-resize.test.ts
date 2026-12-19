import assert from 'node:assert/strict';
import test from 'node:test';
import { newRoom, validateRoom, type RoomDefinition } from '../domain/model.ts';
import { obstacleBounds } from '../domain/obstacles.ts';
import { resizeArena } from './arena-resize.ts';

test('leading edges rebase the room while keeping its opposite edges and geometry in place',()=>{
  const room:RoomDefinition = {...newRoom(),mode:'tracer',trace:[{x:5,y:14},{x:20,y:14}],
    goal:{x:20,y:13,width:2,height:2},food:[{x:9,y:15}]};
  const resized = resizeArena(resizeArena(room,'left',{x:3,y:0}),'top',{x:0,y:-5});
  assert.deepEqual(resized.arena,{width:37,height:33});
  assert.deepEqual(resized.spawn,{x:2,y:19,direction:'right'});
  assert.deepEqual(resized.trace,[{x:2,y:19},{x:17,y:19}]);
  assert.deepEqual(resized.goal,{x:17,y:18,width:2,height:2});
  assert.deepEqual(resized.food,[{x:6,y:20}]);
  assert.equal(resized.obstacles[0].x,room.obstacles[0].x-3);
  assert.equal(resized.obstacles[0].y,room.obstacles[0].y+5);
  assert.doesNotThrow(()=>validateRoom(resized));
  assert.equal(room.arena.width,40);
});

test('shrinking stops at rotated wall bounds and leaves bot loops inside the arena',()=>{
  const room:RoomDefinition = {...newRoom(),obstacles:[{id:'wall',x:25,y:7,width:10,height:2,rotation:90,boostable:true}],
    passiveTargets:[{loop:{x:12,y:10,width:5,height:14},startingScore:0}]};
  const width = resizeArena(room,'right',{x:-100,y:0});
  const bounds = obstacleBounds(room.obstacles[0]);
  assert.equal(width.arena.width,bounds.x+bounds.width);
  const resized = resizeArena(width,'bottom',{x:0,y:-100});
  assert.ok(resized.arena.height>24 && resized.arena.height<24.01);
  assert.deepEqual(resized.passiveTargets,room.passiveTargets);
  assert.doesNotThrow(()=>validateRoom(resized));
  assert.equal(resizeArena(room,'bottom',{x:0,y:1200}).arena.height,1000);
});
