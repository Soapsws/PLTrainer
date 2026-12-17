import test from 'node:test';
import assert from 'node:assert/strict';
import {calibratedProfileId,dalraeProfileId,newRoom,type PersonalBest} from '../domain/model.ts';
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
    assert.equal(rooms[0].local.config.physicsProfile,calibratedProfileId);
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
    assert.deepEqual(loaded[0],{...existing,local:{...existing.local,config:{...existing.local.config,physicsProfile:calibratedProfileId}}});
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
      stored.local.personalBests = {[calibratedProfileId]:personalBest};
      return stored;
    });
    saveRooms(maps);
    const reloaded = loadRooms();
    assert.deepEqual(reloaded.map(map=>map.local.personalBests?.[calibratedProfileId]),records);
    assert.ok(reloaded.every(map=>map.local.config.physicsProfile===calibratedProfileId));
    assert.ok(reloaded.every(map=>!('personalBests' in map.definition) && !('physicsProfile' in map.definition)));
  } finally {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete (globalThis as {localStorage?:Storage}).localStorage;
  }
});

test('older maps migrate from Dalrae and keep their records and later manual choices',()=>{
  const original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const previousBest = {mode:'survival',seconds:9};
  const map = makeStored({...newRoom(),mode:'survival'});
  const legacyConfig = {...map.local.config,physicsProfile:dalraeProfileId};
  let saved = JSON.stringify({version:2,rooms:[{...map,local:{...map.local,config:legacyConfig,personalBest:previousBest}}]});
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:()=>saved, setItem:(_key:string,value:string)=>{saved=value},
  }});
  try {
    const [loaded] = loadRooms();
    assert.equal(loaded.local.config.physicsProfile,calibratedProfileId);
    loaded.local.config.physicsProfile = dalraeProfileId;
    loaded.local.personalBests![calibratedProfileId] = {mode:'survival',seconds:3};
    saveRooms([loaded]);
    const [reloaded] = loadRooms();
    assert.equal(reloaded.local.config.physicsProfile,dalraeProfileId);
    assert.deepEqual(reloaded.local.personalBests,{
      [dalraeProfileId]:previousBest,
      [calibratedProfileId]:{mode:'survival',seconds:3},
    });
  } finally {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete (globalThis as {localStorage?:Storage}).localStorage;
  }
});
