import test from 'node:test';
import assert from 'node:assert/strict';
import { calibratedProfileId, dalraeProfileId, defaultConfig, newRoom, type RunConfig } from '../domain/model.ts';
import { advanceTo, queueDirection } from '../simulation/engine.ts';
import { createRunWithoutJitter as createRun } from '../simulation/run-test-fixtures.ts';
import { advanceRubbing, rubbingCalibration as tuning, type RubbingState } from './calibrated-rubbing.ts';

const fresh = ():RubbingState => ({charge:0,speed:1.5,targetSpeed:1.5});
const near = (actual:number,expected:number) => assert.ok(Math.abs(actual-expected)<1e-9,`${actual} != ${expected}`);
const config:RunConfig = {...defaultConfig,physicsProfile:calibratedProfileId};
const openRoom = () => ({...newRoom(),arena:{width:120,height:40},obstacles:[],spawn:{x:8,y:12,direction:'right' as const}});
const rail = {id:'rail',x:4,y:12.2,width:110,height:.3,boostable:true};

test('calibrated rubbing builds charge quickly near a rail and slowly near the limit',()=>{
  for (const fraction of [0,.25,.8]) {
    const state = fresh();
    const steps = fraction===.8 ? 127 : 9;
    for (let i=1;i<steps;i++) advanceRubbing(state,fraction*tuning.radius);
    assert.ok(state.charge<1);
    advanceRubbing(state,fraction*tuning.radius);
    near(state.charge,1);
    near(state.targetSpeed,4.2);
    const error = 4.2-state.speed;
    for (let i=0;i<3;i++) advanceRubbing(state,.99*tuning.radius);
    near(state.charge,1);
    near(4.2-state.speed,error*(119/120)**3);
    for (let i=0;i<3000;i++) {
      advanceRubbing(state,.99*tuning.radius);
      assert.ok(state.speed<=4.2);
    }
  }
});

test('calibrated rubbing preserves charge history and applies separate rise and fall gains',()=>{
  const state = {charge:1,speed:3,targetSpeed:4.2};
  advanceRubbing(state,.8);
  near(state.charge,.95);
  near(state.targetSpeed,1.5+2.7*.95);
  near(state.speed,3+(state.targetSpeed-3)/120);
  advanceRubbing(state,.4);
  near(state.charge,.95+16/81*.25);
  const coast = {charge:0,speed:3,targetSpeed:1.5};
  advanceRubbing(coast,null);
  near(coast.speed-1.5,(3-1.5)*149/150);
});

test('calibrated runs reset to base speed and only rub eligible parallel obstacle segments',()=>{
  const room = openRoom();
  const perpendicular = createRun({...room,obstacles:[rail],spawn:{...room.spawn,direction:'down'}},config);
  assert.equal(perpendicular.activeBoost,null);
  const parallel = createRun({...room,obstacles:[rail]},config);
  assert.equal(parallel.activeBoost?.id,'rail');
  advanceTo(parallel,.3);
  near(parallel.rubbing!.charge,1);
  const beforeTurn = parallel.rubbing!.charge;
  queueDirection(parallel,'up',parallel.time);
  advanceTo(parallel,parallel.time);
  near(parallel.rubbing!.charge,beforeTurn);
  assert.equal(parallel.activeBoost,null);
  for (const walls of [[],[{...rail,boostable:false}]]) {
    const run = createRun({...room,obstacles:walls},config);
    assert.deepEqual(run.rubbing,fresh());
    advanceTo(run,20);
    near(run.speed,1.5);
    near(run.rubbing!.charge,0);
  }
  const besideBoundary = createRun({...room,spawn:{...room.spawn,y:.3}},config);
  assert.equal(besideBoundary.activeBoost,null);
});

test('calibrated movement and charge are independent of render frame cadence',()=>{
  const room = {...openRoom(),obstacles:[rail]};
  const samples = [60,120,144].map(fps=>{
    const run = createRun(room,config);
    queueDirection(run,'up',1.33);
    queueDirection(run,'right',1.88);
    for (let frame=1;frame<=fps*3;frame++) advanceTo(run,frame/fps);
    assert.equal(run.result,null);
    near(run.bodyState.foodSpeed,0);
    near(run.speed,run.rubbing!.speed);
    return [run.head.x,run.head.y,run.speed,run.rubbing!.charge];
  });
  for (const sample of samples.slice(1)) sample.forEach((value,index)=>near(value,samples[0][index]));
});

test('profile selection stays fixed for a run and the provisional food contribution stays separate',()=>{
  const selection:RunConfig = {...config};
  const room = {...openRoom(),obstacles:[rail]};
  const run = createRun(room,selection);
  selection.physicsProfile = dalraeProfileId;
  const fallback = createRun(room,selection);
  assert.equal(run.profile.version,calibratedProfileId);
  assert.equal(fallback.profile.version,dalraeProfileId);
  assert.equal(fallback.rubbing,null);
  const control = createRun(room,config);
  run.bodyState.combo = 5;
  run.bodyState.lastPickupAt = 0;
  advanceTo(run,.3);
  advanceTo(control,.3);
  near(run.speed,run.rubbing!.speed+run.bodyState.foodSpeed);
  assert.ok(run.speed>control.speed);
  near(run.rubbing!.speed,control.rubbing!.speed);
  near(run.rubbing!.charge,control.rubbing!.charge);
});
