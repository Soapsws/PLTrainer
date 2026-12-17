import test from 'node:test';
import assert from 'node:assert/strict';
import { newRoom } from '../domain/model.ts';
import { isEmptyPastePoint, wallPasteAt } from './wall-paste.ts';

test('wall paste targets exclude components, including a trace segment and hotspot footprint',()=>{
  const room = {...newRoom(),food:[{x:8,y:8}],goal:{x:32,y:10,width:3,height:4}};
  const at = (x:number,y:number)=>isEmptyPastePoint(room,{x,y},.02);
  assert.equal(at(10,10),true);
  for (const [x,y] of [[15,5],[5,14],[5.75,14],[8,8],[33,11],[-1,5]]) assert.equal(at(x,y),false);

  const survival = {...room,mode:'survival' as const,hotspots:[{id:'spot',x:10,y:10,radius:2,start:1,warning:2,active:3}]};
  assert.equal(isEmptyPastePoint(survival,{x:11.8,y:11.8},.02),false);
  const tracer = {...room,mode:'tracer' as const,trace:[{x:5,y:10},{x:10,y:10},{x:10,y:13}]};
  assert.equal(isEmptyPastePoint(tracer,{x:7,y:10.1},.02),false);
  assert.equal(isEmptyPastePoint(tracer,{x:10,y:13.5},.02),false);
});

test('pasted walls preserve size and boostability, fit at the edge, and leave spawn clear',()=>{
  const room = newRoom();
  const wall = {width:2.5,height:3,boostable:false};
  assert.deepEqual(wallPasteAt(room,wall,{x:10,y:10}),{...wall,x:8.75,y:8.5});
  assert.deepEqual(wallPasteAt(room,wall,{x:.1,y:27.9}),{...wall,x:0,y:25});
  assert.equal(wallPasteAt(room,wall,{x:6,y:14}),null);
  assert.equal(wallPasteAt(room,{...wall,width:41},{x:20,y:10}),null);
});
