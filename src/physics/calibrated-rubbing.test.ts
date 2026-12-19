import test from 'node:test';
import assert from 'node:assert/strict';
import { newRoom } from '../domain/model.ts';
import { advanceTo, queueDirection } from '../simulation/engine.ts';
import { createRunWithoutJitter as createRun } from '../simulation/run-test-fixtures.ts';
import { calibratedProfile, foodPickupRules } from './calibrated-profile.ts';
import { advanceRubbing, rubbingCalibration as rules } from './calibrated-rubbing.ts';

const near = (actual:number,expected:number) => assert.ok(Math.abs(actual-expected)<1e-9,`${actual} != ${expected}`);

test('nearby rubbing fills charge in nine ticks and climbs toward the 4.2 speed ceiling',()=>{
  const close = {charge:0,speed:1.5}, far = {...close};
  for (let i=0;i<9;i++) {
    advanceRubbing(close,.2);
    advanceRubbing(far,.64);
  }
  near(close.charge,1);
  assert.ok(far.charge<close.charge && far.speed<close.speed);
  for (let i=0;i<3000;i++) advanceRubbing(close,0);
  near(close.speed,4.2);
  assert.ok(close.speed<=4.2);
});

test('partial charge blends acceleration and coast, and eating uses the larger gain',()=>{
  const coast = {charge:.5,speed:3};
  advanceRubbing(coast,null);
  const charge = .5*.95;
  near(coast.charge,charge);
  near(coast.speed,3+charge/120*1.2-(1-charge)/150*1.5);

  const eating = {charge:1,speed:3};
  advanceRubbing(eating,0,.3);
  near(eating.speed,3+(1-Math.exp(-rules.eatingRate*.3))*1.2);
});

test('merged rubbing and eating give the same trajectory across render frame cadences',()=>{
  const profile = {...calibratedProfile,food:foodPickupRules};
  const room = {...newRoom(),arena:{width:120,height:40},startingScore:400,spawn:{x:10,y:10,direction:'right' as const},
    obstacles:[{id:'rail',x:8,y:10.2,width:104,height:.3,boostable:true}],
    food:[{x:10.4,y:10},{x:10.5,y:10},{x:10.6,y:10}]};
  const samples = [60,120,144].map(fps=>{
    const run = createRun(room,profile);
    queueDirection(run,'up',1.33);
    queueDirection(run,'right',1.88);
    for (let frame=1;frame<=fps*3;frame++) advanceTo(run,frame/fps);
    assert.equal(run.result,null);
    assert.equal(run.bodyState.score,430);
    return [run.head.x,run.head.y,run.speed,run.rubbing!.charge];
  });
  for (const sample of samples.slice(1)) sample.forEach((value,index)=>near(value,samples[0][index]));
});
