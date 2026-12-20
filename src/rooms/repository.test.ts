import test from 'node:test';
import assert from 'node:assert/strict';
import {newRoom,type PersonalBest,type StoredRoom} from '../domain/model.ts';
import {calibratedProfile} from '../physics/calibrated-profile.ts';
import {loadLibrary,makeStored,saveLibrary} from './repository.ts';
import {removeFolder} from "./folders.ts";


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
    saveLibrary({rooms:[first,second],folders:[]});
    const [loadedFirst,loadedSecond] = loadLibrary().rooms;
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
    const rooms=loadLibrary().rooms;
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
    const loaded = loadLibrary().rooms;
    assert.deepEqual(loaded[0],{...existing,definition:{...existing.definition,startingScore:40,latencyMs:30,speedMultiplier:1},
      local:{lastDeath:null,starred:true}});
    assert.equal(loaded.length,1);
    saveLibrary({rooms:loaded,folders:[]});
    assert.deepEqual(loadLibrary().rooms,loaded);
    saveLibrary({rooms:[],folders:[]});
    assert.deepEqual(loadLibrary().rooms,[]);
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
    saveLibrary({rooms:maps,folders:[]});
    const reloaded = loadLibrary().rooms;
    assert.deepEqual(reloaded.map(map=>map.local.personalBest),records);
    assert.ok(reloaded.every(map=>!('personalBest' in map.definition) && !('physicsProfile' in map.definition)));
  } finally {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete (globalThis as {localStorage?:Storage}).localStorage;
  }
});

test('legacy libraries drop old profile choices and records',()=>{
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
    const loaded = loadLibrary().rooms;
    assert.ok(loaded.every(map=>map.local.personalBest===undefined));
    assert.ok(loaded.every(map=>map.definition.startingScore===250));
    assert.ok(loaded.every(map=>map.definition.latencyMs===20 && !('config' in map.local)));
    saveLibrary({rooms:loaded,folders:[]});
    assert.deepEqual(loadLibrary().rooms,loaded);
    assert.equal(JSON.parse(saved).version,6);

    const explicitScore = {...rooms[0],definition:{...rooms[0].definition,startingScore:0,latencyMs:0}};
    saved = JSON.stringify({version:4,rooms:[explicitScore]});
    assert.equal(loadLibrary().rooms[0].definition.startingScore,0);
    assert.equal(loadLibrary().rooms[0].definition.latencyMs,0);

    // Version 2's unkeyed best was earned on the removed profile.
    const [room] = rooms.slice(1);
    saved = JSON.stringify({version:2,rooms:[{...room,local:{
      ...room.local,personalBests:undefined,personalBest:records[1],
    }}]});
    assert.equal(loadLibrary().rooms[0].local.personalBest,undefined);
  } finally {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete (globalThis as {localStorage?:Storage}).localStorage;
  }
});

test('the one-time record reset preserves the rest of the current library and allows new records',()=>{
  const original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const folder = {id:'custom',name:'My maps'};
  const records:PersonalBest[] = [{mode:'navigation'},{mode:'tracer',accuracy:99,scoringVersion:8},{mode:'survival',seconds:40}];
  const rooms = records.map(personalBest=>({
    ...makeStored({...newRoom(),mode:personalBest.mode,trace:[{x:5,y:14},{x:6,y:14}],
      goal:{x:32,y:12,width:2,height:3},startingScore:400,description:'Practice notes'},personalBest.mode),
    folderId:folder.id,local:{lastDeath:{x:4,y:4},starred:true,colors:{wallBorder:'#abcdef'},personalBest},
  }));
  const installedPrebuiltMaps = ['prebuilt:example'];
  let saved = JSON.stringify({version:5,rooms,folders:[folder],installedPrebuiltMaps});
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:()=>saved, setItem:(_key:string,value:string)=>{saved=value},
  }});
  try {
    const reset = loadLibrary();
    const expected = rooms.map(({local:{personalBest:_,...local},...map})=>({...map,local}));
    assert.deepEqual(reset,{rooms:expected,folders:[folder],installedPrebuiltMaps});
    assert.equal(JSON.parse(saved).version,6);
    assert.ok(JSON.parse(saved).rooms.every((map:StoredRoom)=>!('personalBest' in map.local)));
    const [navigation,...others] = reset.rooms;
    const next = {...reset,rooms:[{...navigation,local:{...navigation.local,personalBest:records[0]}},...others]};
    saveLibrary(next);
    assert.deepEqual(loadLibrary(),next);
  } finally {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete (globalThis as Partial<typeof globalThis>).localStorage;
  }
});

test('folder hierarchy persists and removing a folder promotes its contents', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  let saved:string|null = null;
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:()=>saved,
    setItem:(_key:string,value:string)=>{saved=value},
  }});
  try {
    const root = {id:'practice',name:'Practice'};
    const folder = {id:'routes',name:'Routes',parentId:root.id};
    const empty = {id:'empty',name:'Empty',parentId:folder.id};
    saveLibrary({rooms:[{...makeStored(),folderId:folder.id}],folders:[root,folder,empty]});
    const loaded = loadLibrary();
    assert.equal(loaded.rooms[0].folderId,folder.id);
    assert.deepEqual(loaded.folders,[root,folder,empty]);
    const remaining = removeFolder(loaded,folder.id);
    saveLibrary(remaining);
    assert.equal(loadLibrary().rooms[0].folderId,root.id);
    assert.deepEqual(loadLibrary().folders,[root,{...empty,parentId:root.id}]);
  } finally {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete (globalThis as Partial<typeof globalThis>).localStorage;
  }
});
