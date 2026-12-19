import test from 'node:test';
import assert from 'node:assert/strict';
import type { Obstacle } from '../domain/model.ts';
import { snakeSegmentLine } from '../domain/obstacles.ts';
import { firstCollision } from '../physics/geometry.ts';
import { snakeCornerJoins, snapSnakeCorner } from './snake-corners.ts';

const horizontal:Obstacle = {id:'h',kind:'snake-segment',boostable:true,x:2,y:3.92,width:2,height:.16};
const vertical:Obstacle = {...horizontal,id:'v',x:3,y:4.92,rotation:90};

test('an aligned corner fills the body only and a real gap stays open',()=>{
  const walls = [horizontal,vertical];
  assert.deepEqual(snakeCornerJoins(walls).get('v'),[{x:3.92,y:3.92,width:.16,height:.16}]);
  assert.equal(snakeCornerJoins([horizontal,{...vertical,y:vertical.y+.001}]).size,0);
  assert.equal(snakeCornerJoins([horizontal,{...vertical,boostable:false}]).size,0);
  const tileOnly = {from:{x:4.065,y:3.95},to:{x:4.03,y:3.95}};
  assert.equal(firstCollision(tileOnly,{width:10,height:10},walls,null,[]),null);
  assert.ok(firstCollision({from:{x:3.9,y:4.2},to:{x:4.1,y:4.2}},{width:10,height:10},walls,null,[]));
});

test('endpoint snapping uses the closest compatible perpendicular segment inside its range',()=>{
  const offset = {...vertical,x:3.035,y:4.925};
  const snapped = snapSnakeCorner(offset,[horizontal],.1);
  const [a] = snakeSegmentLine(snapped), [,b] = snakeSegmentLine(horizontal);
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<1e-12);
  assert.equal(snapSnakeCorner(offset,[horizontal],.025),offset);
  assert.equal(snapSnakeCorner(offset,[{...horizontal,color:'#123456'}],.1),offset);
});
