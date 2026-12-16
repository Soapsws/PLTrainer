import test from 'node:test';
import assert from 'node:assert/strict';
import {newRoom,type PersonalBest} from '../domain/model.ts';
import {referenceLengthForScore} from '../physics/reference.ts';
import {loadRooms,makeStored,saveRooms} from './repository.ts';

test('legacy stored lengths convert to score without changing body size',()=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const saved=JSON.stringify([{id:'existing',definition:newRoom('Stored room'),local:{config:{startingLength:4,latencyMs:42},lastDeath:{x:12,y:6}}}]);
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>saved}});
  try{
    const rooms=loadRooms();
    assert.equal(rooms[0].id,'existing');
    assert.equal(rooms[0].definition.name,'Stored room');
    assert.equal(referenceLengthForScore(rooms[0].local.config.startingScore),4);
    assert.equal(rooms[0].local.config.latencyMs,42);
    assert.deepEqual(rooms[0].local.lastDeath,{x:12,y:6});
  }finally{if(original)Object.defineProperty(globalThis,'localStorage',original);else delete (globalThis as {localStorage?:Storage}).localStorage}
});

test('existing libraries get both new maps once and can delete them normally',()=>{
  const original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const existing = {id:'custom',definition:newRoom('Custom'),local:{config:{startingScore:40,latencyMs:30},lastDeath:null,starred:true}};
  let saved = JSON.stringify([existing]);
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:()=>saved, setItem:(_key:string,value:string)=>{saved=value},
  }});
  try {
    const loaded = loadRooms();
    assert.deepEqual(loaded[0],existing);
    assert.deepEqual(loaded.slice(1).map(map=>map.definition.name),['Tracer switchbacks','Survival bloom']);
    saveRooms(loaded.slice(0,2));
    assert.deepEqual(loadRooms().map(map=>map.id),loaded.slice(0,2).map(map=>map.id));
    saveRooms([]);
    assert.deepEqual(loadRooms(),[]);
  } finally {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete (globalThis as {localStorage?:Storage}).localStorage;
  }
});

test('personal bests survive reload without being included in map definitions',()=>{
  const original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  let saved:string|null = null;
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:()=>saved, setItem:(_key:string,value:string)=>{saved=value},
  }});
  try {
    const records:PersonalBest[] = [{mode:'navigation'},{mode:'survival',seconds:7.125},{mode:'tracer',accuracy:98.75}];
    const maps = records.map(personalBest=>{
      const stored = makeStored({...newRoom(),mode:personalBest.mode,
        goal:{x:33,y:12,width:2,height:3},trace:[{x:5,y:14},{x:6,y:14}]});
      stored.local.personalBest = personalBest;
      return stored;
    });
    saveRooms(maps);
    const reloaded = loadRooms();
    assert.deepEqual(reloaded.map(map=>map.local.personalBest),records);
    assert.ok(reloaded.every(map=>!('personalBest' in map.definition)));
  } finally {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete (globalThis as {localStorage?:Storage}).localStorage;
  }
});
