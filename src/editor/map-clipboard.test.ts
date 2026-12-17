import test from 'node:test';
import assert from 'node:assert/strict';
import { maxHotspots, newRoom, roomJSON, validateRoom } from '../domain/model.ts';
import { obstacleBounds, rectCenter } from '../domain/obstacles.ts';
import { resizeObstacle } from '../rendering/wall-handles.ts';
import { hotspotAt, hotspotPasteAt, isEmptyPastePoint, wallPasteAt } from './map-clipboard.ts';

test('wall paste targets exclude components, including a trace segment and hotspot footprint',()=>{
  const room = {...newRoom(),food:[{x:8,y:8}],goal:{x:32,y:10,width:3,height:4}};
  const at = (x:number,y:number)=>isEmptyPastePoint(room,{x,y},.02);
  assert.equal(at(10,10),true);
  for (const [x,y] of [[15,5],[5,14],[5.75,14],[8,8],[33,11],[-1,5]]) assert.equal(at(x,y),false);

  const survival = {...room,mode:'survival' as const,hotspots:[{id:'spot',x:10,y:10,radius:2,start:1,warning:2,active:3}]};
  assert.equal(isEmptyPastePoint(survival,{x:11.8,y:11.8},.02),false);
  const tracer = {...room,goal:null,mode:'tracer' as const,trace:[{x:5,y:10},{x:10,y:10},{x:10,y:13}]};
  assert.equal(isEmptyPastePoint(tracer,{x:7,y:10.1},.02),false);
  assert.equal(isEmptyPastePoint(tracer,{x:10,y:13.5},.02),false);
  assert.equal(isEmptyPastePoint({...tracer,goal:room.goal},{x:33,y:11},.02),false);
});

test('pasted walls preserve size and boostability, fit at the edge, and leave spawn clear',()=>{
  const room = newRoom();
  const wall = {width:2.5,height:3,boostable:false};
  assert.deepEqual(wallPasteAt(room,wall,{x:10,y:10}),{...wall,x:8.75,y:8.5});
  assert.deepEqual(wallPasteAt(room,wall,{x:.1,y:27.9}),{...wall,x:0,y:25});
  assert.equal(wallPasteAt(room,wall,{x:6,y:14}),null);
  assert.equal(wallPasteAt(room,{...wall,width:41},{x:20,y:10}),null);
});

test('a rotated snake segment can be pasted at the arena edge, resized, and round-tripped',()=>{
  const room = newRoom();
  const shape = {width:4,height:.16,boostable:true,rotation:90,kind:'snake-segment' as const};
  const placed = wallPasteAt(room,shape,{x:.02,y:1});
  assert.ok(placed);
  assert.ok(Math.abs(obstacleBounds(placed).y)<1e-10);
  const segment = {...placed,id:'snake'};
  const next = {...segment,...resizeObstacle(segment,'right',{x:0,y:2},room.arena)};
  assert.equal(next.width,6);
  assert.ok(Math.abs(rectCenter(next).y-rectCenter(segment).y-1)<1e-10);
  assert.equal(next.height,shape.height);
  const saved = validateRoom(JSON.parse(roomJSON({...room,obstacles:[next]})));
  assert.deepEqual(saved.obstacles,[next]);
  assert.throws(()=>validateRoom({...saved,obstacles:[{...next,height:.2}]}),/snake thickness/);
});

test('hotspots can be selected across their footprint and near their resize handles',()=>{
  const spot = {id:'lower',x:10,y:10,radius:2,start:1,warning:2,active:3};
  const upper = {...spot,id:'upper',x:11};
  const room = {...newRoom(),mode:'survival' as const,hotspots:[spot,upper]};
  assert.deepEqual(hotspotAt(room,{x:9.2,y:8.2},.02),{spot:upper,resize:false});
  assert.deepEqual(hotspotAt(room,{x:13.1,y:12.1},.02),{spot:upper,resize:true});
  assert.equal(isEmptyPastePoint(room,{x:13.1,y:12.1},.02),false);
  assert.equal(hotspotAt(room,{x:13.3,y:12.3},.02),null);
});

test('hotspot paste preserves radius and timing, and respects mode and count limits',()=>{
  const room = {...newRoom(),mode:'survival' as const};
  const hotspot = {radius:2,start:1,warning:2,active:3,repeat:6};
  const point = {x:19,y:12};
  assert.deepEqual(hotspotPasteAt(room,hotspot,point),{...hotspot,...point});
  assert.equal(hotspotPasteAt(newRoom(),hotspot,point),null);
  assert.equal(hotspotPasteAt(room,hotspot,{x:-1,y:12}),null);
  const hotspots = Array.from({length:maxHotspots},(_,i)=>({...hotspot,...point,id:String(i)}));
  assert.equal(hotspotPasteAt({...room,hotspots},hotspot,point),null);
});
