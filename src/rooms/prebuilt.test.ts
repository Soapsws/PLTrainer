import test from 'node:test';
import assert from 'node:assert/strict';
import { modeFor, validateRoom } from '../domain/model.ts';
import { defaultColors } from '../rendering/colors.ts';
import { liveTraceAccuracy, sampleTrace, startTrace, traceAccuracy } from '../simulation/trace-scoring.ts';
import { removeFolder, type MapLibrary } from './folders.ts';
import { exportLibrary, mergeLibraries, readLibraryBackup } from './library-backup.ts';
import { installPrebuiltMaps, prebuiltMaps } from './prebuilt.ts';
import { loadLibrary, makeStored, saveLibrary } from './repository.ts';

test('Pro penalizes a wide final turn on Wall Stake before reaching the goal', () => {
  const {trace:points,goal} = prebuiltMaps[0].definition;
  assert.ok(points && goal);
  for (const offset of [0,.06]) {
    const trace = startTrace(points,goal,'pro');
    const path = points.map(point=>({...point}));
    path[path.length-2].y += offset;
    path[path.length-1].y += offset;
    path[path.length-1].x = goal.x-.01;
    let distance = 0;
    for (let index=1; index<path.length; index++) {
      const from = path[index-1], to = path[index];
      const moved = Math.hypot(to.x-from.x,to.y-from.y);
      sampleTrace(trace,from,to,distance,moved);
      distance += moved;
    }
    const beforeGoal = liveTraceAccuracy(trace)!;
    const from = path.at(-1)!;
    sampleTrace(trace,from,{x:goal.x,y:from.y},distance,goal.x-from.x);
    const final = traceAccuracy(trace);
    if (offset===0) assert.equal(final,100);
    else assert.ok(final>91 && final<93);
    assert.ok(Math.abs(final-beforeGoal)<.5,`Live ${beforeGoal}%, final ${final}%`);
  }
});

test('a new and an existing library both get the released maps once', () => {
  const fresh = installPrebuiltMaps({rooms:[],folders:[]});
  assert.deepEqual(fresh.rooms.map(map=>[map.definition.name,modeFor(map.definition)]),[
    ['4-Direction Wall Stake Trace','tracer'],
    ['Corridor Navigation 1','navigation'],
    ['Small Canvas, Fast Line','freestyle'],
    ['Hotspot Grid','survival'],
    ['Passive Target Practice','freestyle'],
    ['Defensive Looper Practice','freestyle'],
  ]);
  assert.equal(fresh.folders.length,1);
  assert.equal(fresh.folders[0].name,'Pre-Built Maps');
  assert.ok(fresh.rooms.every(map=>map.folderId===fresh.folders[0].id));
  assert.equal(fresh.rooms[2].definition.startingScore,60_000);
  assert.equal(installPrebuiltMaps(fresh),fresh);

  const personal = makeStored(undefined,'personal');
  const existing = installPrebuiltMaps({rooms:[personal],folders:[]});
  assert.equal(existing.rooms[0],personal);
  assert.deepEqual(existing.rooms.slice(1).map(map=>map.id),fresh.rooms.map(map=>map.id));
});

test('a later pack adds only its new maps and preserves changes to earlier maps', () => {
  const seeded = installPrebuiltMaps({rooms:[],folders:[]},prebuiltMaps.slice(0,3));
  const current = removeFolder(seeded,seeded.folders[0].id);
  const edited = {...current.rooms[0],definition:{...current.rooms[0].definition,name:'My trace'}};
  const updated = installPrebuiltMaps({...current,rooms:[edited,...current.rooms.slice(1)]});
  assert.equal(updated.rooms.length,6);
  assert.equal(updated.rooms[0],edited);
  assert.equal(updated.rooms[0].folderId,undefined);
  assert.deepEqual(updated.rooms.slice(1,3),current.rooms.slice(1));
  assert.equal(updated.rooms[3].definition.name,'Hotspot Grid');
  assert.equal(updated.folders.find(folder=>folder.id===updated.rooms[3].folderId)?.name,'Pre-Built Maps');
});

test('the Small Canvas score update runs once and preserves local map choices', () => {
  const map = prebuiltMaps[2];
  const room = makeStored({...map.definition,startingScore:6600},map.id);
  const saved = {...room,local:{...room.local,starred:true},folderId:'practice'};
  const legacy = {rooms:[saved],folders:[{id:'practice',name:'Practice'}],installedPrebuiltMaps:[map.id]};
  const updated = installPrebuiltMaps(legacy,[map]);
  assert.deepEqual(updated.rooms,[{...saved,definition:{...saved.definition,startingScore:60_000}}]);
  assert.equal(updated.folders,legacy.folders);
  const editedAfterUpdate = {...updated,rooms:[saved]};
  assert.equal(installPrebuiltMaps(editedAfterUpdate,[map]),editedAfterUpdate);

  const custom = {...saved,definition:{...saved.definition,startingScore:500}};
  assert.deepEqual(installPrebuiltMaps({...legacy,rooms:[custom]},[map]).rooms,[custom]);
  assert.deepEqual(installPrebuiltMaps({...legacy,rooms:[]},[map]).rooms,[]);
});

test('the obstacle course updates the original built-in layout and preserves customized layouts', () => {
  const map = prebuiltMaps.find(map=>map.id==='prebuilt:passive-target-practice')!;
  const {bots,...definition} = map.definition;
  const legacy = validateRoom({...definition,obstacles:[],passiveTarget:{loop:bots![0].patrol,startingScore:bots![0].startingScore},latencyMs:40});
  const saved = {...makeStored(legacy,map.id),folderId:'practice',local:{lastDeath:null,starred:true}};
  const library = {rooms:[saved],folders:[{id:'practice',name:'Practice'}],installedPrebuiltMaps:[map.id]};
  const updated = installPrebuiltMaps(library,[map]);
  assert.deepEqual(updated.rooms[0],{...saved,definition:{...map.definition,latencyMs:40}});
  assert.equal(installPrebuiltMaps(updated,[map]),updated);
  assert.equal(installPrebuiltMaps({...library,rooms:[]},[map]).rooms.length,0);

  const custom = {...saved,definition:{...legacy,obstacles:[{id:'custom-wall',x:2,y:2,width:1,height:1,boostable:true}]}};
  assert.equal(installPrebuiltMaps({...library,rooms:[custom]},[map]).rooms[0],custom);
});

test('the Hotspot Grid update refreshes previous layouts and preserves custom maps and records', () => {
  const map = prebuiltMaps.find(map=>map.id==='prebuilt:hotspot-grid')!;
  for (const layout of map.layoutUpdate!.previous) {
    const previous = validateRoom({...map.definition,...layout,latencyMs:25});
    const saved = {...makeStored(previous,map.id),folderId:'practice',
      local:{lastDeath:null,starred:true,personalBest:{mode:'survival' as const,seconds:40.35}}};
    const library = {rooms:[saved],folders:[{id:'practice',name:'Practice'}],
      installedPrebuiltMaps:[map.id,`${map.id}:layout:short-respawn-grid`,`${map.id}:layout:staggered-spawns`]};
    const updated = installPrebuiltMaps(library,[map]);
    assert.deepEqual(updated.rooms[0],{...saved,definition:{...map.definition,latencyMs:25}});
    assert.equal(installPrebuiltMaps(updated,[map]),updated);
    assert.equal(installPrebuiltMaps({...library,rooms:[]},[map]).rooms.length,0);

    const [first,...other] = previous.hotspots!;
    const custom = {...saved,definition:{...previous,hotspots:[{...first,repeat:10},...other]}};
    assert.equal(installPrebuiltMaps({...library,rooms:[custom]},[map]).rooms[0],custom);
  }
});

test('the published obstacle course loads with cardinal walls and snake segments on both fresh and existing installs', () => {
  const map = prebuiltMaps.find(map=>map.id==='prebuilt:passive-target-practice')!;
  assert.ok(map.definition.obstacles.every(wall=>(wall.rotation ?? 0)%90===0));
  const previous = {...map.definition,obstacles:map.definition.obstacles.map(wall=>{
    if (wall.id==='angled-wall') return {...wall,rotation:18};
    if (wall.id==='angled-snake') return {...wall,rotation:35};
    return wall;
  })};
  const storage = new Map<string,string>();
  const descriptor = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:(key:string)=>storage.get(key) ?? null,
    setItem:(key:string,value:string)=>storage.set(key,value),
  }});
  try {
    const stock = installPrebuiltMaps({rooms:[],folders:[]},[map]);
    saveLibrary({...stock,rooms:[{...stock.rooms[0],definition:previous,local:{lastDeath:null,starred:true}}]});
    const updated = installPrebuiltMaps(loadLibrary(),[map]);
    assert.deepEqual(updated.rooms[0].definition,map.definition);
    assert.equal(updated.rooms[0].local.starred,true);
    assert.equal(updated.rooms[0].folderId,stock.rooms[0].folderId);
  } finally {
    if (descriptor) Object.defineProperty(globalThis,'localStorage',descriptor);
    else delete (globalThis as {localStorage?:Storage}).localStorage;
  }
});

test('deletions survive both a browser reload and a library backup', () => {
  const seeded = installPrebuiltMaps({rooms:[],folders:[]});
  const deleted:MapLibrary = {...seeded,rooms:[],folders:[]};
  const storage = new Map<string,string>();
  const original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:(key:string)=>storage.get(key) ?? null,
    setItem:(key:string,value:string)=>storage.set(key,value),
  }});
  try {
    saveLibrary(deleted);
    assert.deepEqual(installPrebuiltMaps(loadLibrary()),deleted);
    const imported = readLibraryBackup(exportLibrary(deleted,defaultColors));
    const restored = mergeLibraries({rooms:[],folders:[]},imported);
    assert.deepEqual(installPrebuiltMaps(restored),deleted);
  } finally {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete (globalThis as {localStorage?:Storage}).localStorage;
  }
});
