import test from 'node:test';import assert from 'node:assert/strict';import {newRoom,type RoomDefinition} from '../domain/model.ts';import {defaultProfile} from '../physics/profile.ts';import {advanceTo,createRun,queueDirection} from './engine.ts';
const room=()=>{const r=newRoom();r.obstacles=[];r.goal=null;r.spawn={x:10,y:10,direction:'right'};return r};
test('straight movement and body length',()=>{const s=createRun(room(),{startingLength:4.85,latencyMs:0});advanceTo(s,1);assert.ok(Math.abs(s.head.x-13.61)<.02);assert.ok(Math.abs(s.head.x-s.body.at(-1)!.x-4.85)<.02)});
test('input time independent of render intervals',()=>{const a=createRun(room(),{startingLength:4.85,latencyMs:0}),b=createRun(room(),{startingLength:4.85,latencyMs:0});queueDirection(a,'down',.23);queueDirection(b,'down',.23);advanceTo(a,1);for(let i=1;i<=120;i++)advanceTo(b,i/120);assert.ok(Math.abs(a.head.x-b.head.x)<1e-6);assert.ok(Math.abs(a.head.y-b.head.y)<1e-6)});
test('swept thin goal and obstacle',()=>{const r=room();r.goal={x:11,y:9,width:.01,height:2};let s=createRun(r,{startingLength:4.85,latencyMs:0});advanceTo(s,1);assert.equal(s.result?.kind,'completed');r.goal=null;r.obstacles=[{id:'wall',x:11,y:9,width:.01,height:2,boostable:false}];s=createRun(r,{startingLength:4.85,latencyMs:0});advanceTo(s,1);assert.equal(s.result?.kind,'death')});
test('boost only from boostable surface',()=>{const r=room();r.obstacles=[{id:'rail',x:11,y:10.15,width:8,height:.3,boostable:true}];const a=createRun(r,{startingLength:4.85,latencyMs:0});advanceTo(a,.5);assert.ok(a.speed>defaultProfile.movement.baseSpeed);r.obstacles[0].boostable=false;const b=createRun(r,{startingLength:4.85,latencyMs:0});advanceTo(b,.5);assert.equal(b.speed,defaultProfile.movement.baseSpeed)});
test('injected timing profile changes execution time',()=>{const p={...defaultProfile,timing:{scheduleInput:(t:number)=>t+.4}};const s=createRun(room(),{startingLength:4.85,latencyMs:100},p);queueDirection(s,'down',.2);advanceTo(s,.3);assert.equal(s.direction,'right');advanceTo(s,.7);assert.equal(s.direction,'down')});
test('point head passes with visible body overlap until centerline reaches solid obstacle',()=>{const r=room();r.obstacles=[{id:'near',x:11,y:10.04,width:1,height:2,boostable:false}];const s=createRun(r,{startingLength:4.85,latencyMs:0});advanceTo(s,1);assert.equal(s.result,null);assert.ok(s.head.x>11)});
test('death position and marker coordinate are the exact obstacle boundary crossing',()=>{const r=room();r.obstacles=[{id:'wall',x:11,y:9,width:.001,height:2,boostable:false}];const s=createRun(r,{startingLength:4.85,latencyMs:0});advanceTo(s,1);assert.equal(s.result?.kind,'death');assert.ok(Math.abs(s.head.x-11)<1e-10);assert.deepEqual(s.result?.position,s.head)});
test('room boundary is hit at the actual boundary, independent of zoom and thickness',()=>{const r=room();r.arena.width=12;const p={...defaultProfile,dimensions:{...defaultProfile.dimensions,thicknessForLength:()=>4,zoomForLength:()=>100}};const s=createRun(r,{startingLength:4.85,latencyMs:0},p);advanceTo(s,2);assert.equal(s.result?.kind,'death');assert.ok(Math.abs(s.head.x-12)<1e-10)});
test('self crossing hits the older body centerline but close parallel movement survives',()=>{const r=room();r.spawn.x=30;const s=createRun(r,{startingLength:20,latencyMs:0});s.body=[{x:10,y:10},{x:10,y:7},{x:12,y:7},{x:12,y:12},{x:8,y:12},{x:8,y:10}];s.head={x:10,y:10};s.direction='right';advanceTo(s,1);assert.equal(s.result?.kind,'death');assert.equal(s.result?.detail,'self');assert.ok(Math.abs(s.head.x-12)<1e-10);
  const t=createRun(r,{startingLength:20,latencyMs:0});t.body=[{x:10,y:10},{x:10,y:7},{x:12,y:7},{x:12,y:10.04},{x:8,y:10.04},{x:8,y:10}];t.head={x:10,y:10};t.direction='right';advanceTo(t,.4);assert.equal(t.result,null)});
test('active boost source follows eligible surface and clears while speed decays',()=>{const r=room();r.obstacles=[{id:'rail',x:10,y:11,width:2,height:.2,boostable:true}];const s=createRun(r,{startingLength:4.85,latencyMs:0});assert.equal(s.activeBoost?.id,'rail');advanceTo(s,.58);assert.equal(s.activeBoost,null);assert.ok(s.speed>defaultProfile.movement.baseSpeed)});
test('arena boundary is a boost source when parallel and never a body source',()=>{const r=room();r.spawn={x:10,y:1,direction:'right'};const s=createRun(r,{startingLength:4.85,latencyMs:0});assert.equal(s.activeBoost?.kind,'boundary');assert.deepEqual(s.activeBoost?.point,{x:10,y:0});r.spawn={x:10,y:10,direction:'right'};const b=createRun(r,{startingLength:4.85,latencyMs:0});assert.equal(b.activeBoost,null)});
test('maximum provisional speed cannot tunnel through a thin obstacle',()=>{const r=room();r.obstacles=[{id:'thin',x:10.025,y:9,width:.0001,height:2,boostable:false}];const p={...defaultProfile,movement:{...defaultProfile.movement,baseSpeed:9.7,advanceSpeed:()=>9.7}};const s=createRun(r,{startingLength:4.85,latencyMs:0},p);advanceTo(s,1/240);assert.equal(s.result?.kind,'death');assert.ok(Math.abs(s.head.x-10.025)<1e-10)});

test('nearer cardinal surface accelerates faster without changing the speed ceiling',()=>{
  const rail={id:'rail',x:8,y:11,width:20,height:.2,boostable:true};
  const near=room(),far=room();near.obstacles=[rail];far.obstacles=[rail];far.spawn.y=9.5;
  const a=createRun(near,{startingLength:4.85,latencyMs:0}),b=createRun(far,{startingLength:4.85,latencyMs:0});
  advanceTo(a,.5);advanceTo(b,.5);
  assert.ok(a.speed>b.speed);
  assert.ok(b.speed>defaultProfile.movement.baseSpeed);
  advanceTo(a,20);assert.ok(a.speed<=defaultProfile.movement.candidateHighSpeed);
});
test('turning preserves speed, and stepped surfaces can become the new source',()=>{
  const r=room();r.obstacles=[{id:'first',x:8,y:11,width:4.2,height:.2,boostable:true},{id:'step',x:12.2,y:10.5,width:5,height:.2,boostable:true}];
  const s=createRun(r,{startingLength:4.85,latencyMs:0});
  assert.equal(s.activeBoost?.id,'first');
  advanceTo(s,.7);
  assert.equal(s.activeBoost?.id,'step');
  assert.ok(s.speed>defaultProfile.movement.baseSpeed);
  const speed=s.speed;queueDirection(s,'down',s.time);advanceTo(s,s.time);
  assert.equal(s.speed,speed);
  assert.equal(s.direction,'down');
});
