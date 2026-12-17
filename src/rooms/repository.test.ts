import test from 'node:test';
import assert from 'node:assert/strict';
import {newRoom,type PersonalBest} from '../domain/model.ts';
import {calibratedProfile} from '../physics/calibrated-profile.ts';
import {loadRooms,makeStored,saveRooms} from './repository.ts';

test('map color overrides reload independently and stay out of map definitions',()=>{
  const original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  let saved:string|null = null;
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:()=>saved,
    setItem:(_key:string,value:string)=>{saved=value},
  }});
  try {
    const first = makeStored(undefined,'first');
    const second = makeStored(undefined,'second');
    first.local.colors = {body:'#123456',wall:'invalid'};
    second.local.colors = {body:'#abcdef',hotspotWarning:'#123abc'};
    saveRooms([first,second]);
    const [loadedFirst,loadedSecond] = loadRooms();
    assert.deepEqual(loadedFirst.local.colors,{body:'#123456'});
    assert.deepEqual(loadedSecond.local.colors,{body:'#abcdef',hotspotWarning:'#123abc'});
    assert.deepEqual(loadedFirst.definition,first.definition);
  } finally {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete (globalThis as {localStorage?:Storage}).localStorage;
  }
});

test('legacy stored lengths convert to score without changing body size',()=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const saved=JSON.stringify([{id:'existing',definition:newRoom('Stored room'),local:{config:{startingLength:4,latencyMs:42},lastDeath:{x:12,y:6}}}]);
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>saved}});
  try{
    const rooms=loadRooms();
    assert.equal(rooms[0].id,'existing');
    assert.equal(rooms[0].definition.name,'Stored room');
    assert.equal(calibratedProfile.growth.lengthForScore(rooms[0].definition.startingScore!),4);
    assert.equal(rooms[0].definition.latencyMs,42);
    assert.ok(!('config' in rooms[0].local));
    assert.deepEqual(rooms[0].local.lastDeath,{x:12,y:6});
  }finally{if(original)Object.defineProperty(globalThis,'localStorage',original);else delete (globalThis as {localStorage?:Storage}).localStorage}
});

test('loading an existing library preserves its maps without adding starter maps',()=>{
  const original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const existing = {id:'custom',definition:newRoom('Custom'),local:{config:{startingScore:40,latencyMs:30},lastDeath:null,starred:true}};
  let saved = JSON.stringify([existing]);
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:()=>saved, setItem:(_key:string,value:string)=>{saved=value},
  }});
  try {
    const loaded = loadRooms();
    assert.deepEqual(loaded[0],{...existing,definition:{...existing.definition,startingScore:40,latencyMs:30},
      local:{lastDeath:null,starred:true}});
    assert.equal(loaded.length,1);
    saveRooms(loaded);
    assert.deepEqual(loadRooms(),loaded);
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
    assert.ok(reloaded.every(map=>!('personalBest' in map.definition) && !('physicsProfile' in map.definition)));
  } finally {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete (globalThis as {localStorage?:Storage}).localStorage;
  }
});

test('legacy libraries drop old profile choices and retain only comparable records',()=>{
  const original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const records = [
    {mode:'navigation'}, {mode:'survival',seconds:9}, {mode:'tracer',accuracy:100},
  ] as const;
  const rooms = records.map(record=>{
    const map = makeStored({...newRoom(),mode:record.mode,
      goal:{x:33,y:12,width:2,height:3},trace:[{x:5,y:14},{x:6,y:14}]});
    const {startingScore:_,latencyMs:_latency,...legacyDefinition} = map.definition;
    return {...map,definition:legacyDefinition,local:{...map.local,
      config:{startingScore:250,latencyMs:20,physicsProfile:'dalrae-local-1'},
      personalBests:{'calibrated-rubbing-v1':record,'dalrae-local-1':{...record,seconds:99}},
    }};
  });
  let saved = JSON.stringify({version:3,rooms});
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:()=>saved, setItem:(_key:string,value:string)=>{saved=value},
  }});
  try {
    const loaded = loadRooms();
    assert.deepEqual(loaded.map(map=>map.local.personalBest),[records[0],records[1],undefined]);
    assert.ok(loaded.every(map=>map.definition.startingScore===250));
    assert.ok(loaded.every(map=>map.definition.latencyMs===20 && !('config' in map.local)));
    saveRooms(loaded);
    assert.deepEqual(loadRooms(),loaded);
    assert.equal(JSON.parse(saved).version,4);

    const explicitScore = {...rooms[0],definition:{...rooms[0].definition,startingScore:0,latencyMs:0}};
    saved = JSON.stringify({version:4,rooms:[explicitScore]});
    assert.equal(loadRooms()[0].definition.startingScore,0);
    assert.equal(loadRooms()[0].definition.latencyMs,0);

    // Version 2's unkeyed best was earned on the removed profile.
    const [room] = rooms.slice(1);
    saved = JSON.stringify({version:2,rooms:[{...room,local:{
      ...room.local,personalBests:undefined,personalBest:records[1],
    }}]});
    assert.equal(loadRooms()[0].local.personalBest,undefined);
  } finally {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete (globalThis as {localStorage?:Storage}).localStorage;
  }
});
