import test from 'node:test';
import assert from 'node:assert/strict';
import { modeFor, readSavedRoomDefinition, validateRoom } from '../domain/model.ts';
import { defaultColors } from '../rendering/colors.ts';
import { liveTraceAccuracy, sampleTrace, startTrace, traceAccuracy } from '../simulation/trace-scoring.ts';
import { removeFolder, type MapLibrary } from './folders.ts';
import { exportLibrary, mergeLibraries, readLibraryBackup } from './library-backup.ts';
import { installPrebuiltMaps, prebuiltMaps } from './prebuilt.ts';
import { loadLibrary, makeStored, saveLibrary } from './repository.ts';
import previousPractice from './prebuilt/passive-target-practice-legacy.json' with {type:'json'};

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
    ['P-Turn','freestyle'],
    ['Hug Boostable Body','tracer'],
    ['Layered Gourd, Guarded Exit','survival'],
  ]);
  const [root,firstPack,secondPack] = fresh.folders;
  assert.deepEqual(fresh.folders.map(folder=>folder.name),['Pre-Built Maps','Pack 1','Pack 2']);
  assert.equal(firstPack.parentId,root.id);
  assert.equal(secondPack.parentId,root.id);
  assert.ok(fresh.rooms.slice(0,4).every(map=>map.folderId===firstPack.id));
  assert.ok(fresh.rooms.slice(4).every(map=>map.folderId===secondPack.id));
  assert.equal(fresh.rooms[2].definition.startingScore,60_000);
  assert.equal(installPrebuiltMaps(fresh),fresh);

  const personal = makeStored(undefined,'personal');
  const existing = installPrebuiltMaps({rooms:[personal],folders:[]});
  assert.equal(existing.rooms[0],personal);
  assert.deepEqual(existing.rooms.slice(1).map(map=>map.id),fresh.rooms.map(map=>map.id));
});

test('a later pack adds only its new maps and preserves changes to earlier maps', () => {
  const seeded = installPrebuiltMaps({rooms:[],folders:[]},prebuiltMaps.slice(0,3));
  const current = removeFolder(removeFolder(seeded,seeded.folders[1].id),seeded.folders[0].id);
  const edited = {...current.rooms[0],definition:{...current.rooms[0].definition,name:'My trace'}};
  const updated = installPrebuiltMaps({...current,rooms:[edited,...current.rooms.slice(1)]});
  assert.equal(updated.rooms.length,8);
  assert.equal(updated.rooms[0],edited);
  assert.equal(updated.rooms[0].folderId,undefined);
  assert.deepEqual(updated.rooms.slice(1,3),current.rooms.slice(1));
  assert.equal(updated.rooms[3].definition.name,'Hotspot Grid');
  assert.equal(updated.folders.find(folder=>folder.id===updated.rooms[3].folderId)?.name,'Pack 1');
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
  const {bots,...definition} = validateRoom(previousPractice);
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
  const stockLayout = validateRoom(previousPractice);
  const previous = {...stockLayout,obstacles:stockLayout.obstacles.map(wall=>{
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
    saveLibrary({...stock,installedPrebuiltMaps:[map.id],
      rooms:[{...stock.rooms[0],definition:previous,local:{lastDeath:null,starred:true}}]});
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

test('upgrading a flat library moves built-in maps into packs and retires only the official Looper map',()=>{
  const stock = prebuiltMaps.slice(0,5).map(map=>({...makeStored(map.definition,map.id),folderId:'prebuilt-maps'}));
  const local = {...stock[0],definition:{...stock[0].definition,latencyMs:30,traceDifficulty:'pro' as const},
    local:{lastDeath:null,starred:true}};
  const moved = {...stock[1],folderId:'personal-folder'};
  const legacy = {rooms:[local,moved,...stock.slice(2),makeStored(undefined,'prebuilt:defensive-looper-practice'),
    makeStored(undefined,'personal-map')],folders:[{id:'prebuilt-maps',name:'Pre-Built Maps'},
      {id:'personal-folder',name:'Mine'}],installedPrebuiltMaps:[...stock.map(room=>room.id),'prebuilt:defensive-looper-practice']};
  const updated = installPrebuiltMaps(legacy);
  assert.deepEqual(updated.rooms[0],{...local,folderId:'prebuilt-pack-1'});
  assert.equal(updated.rooms[1],moved);
  assert.equal(updated.rooms[4].folderId,'prebuilt-pack-2');
  assert.ok(!updated.rooms.some(room=>room.id==='prebuilt:defensive-looper-practice'));
  assert.ok(updated.rooms.some(room=>room.id==='personal-map'));
  assert.equal(installPrebuiltMaps(updated),updated);

  const movedAgain = {...updated,rooms:[local,...updated.rooms.slice(1)]};
  assert.equal(installPrebuiltMaps(movedAgain),movedAgain);
});

test('a retired bot in an older saved map or backup leaves the map and passive bots usable',()=>{
  const passive = validateRoom(previousPractice).bots![0];
  const definition = {...makeStored().definition,bots:[passive,{...passive,id:'retired',type:'defensive-looper',x:24,y:6}]};
  assert.deepEqual(readSavedRoomDefinition(definition).bots,[passive]);
  assert.throws(()=>validateRoom(definition),/invalid model/);
  const backup = JSON.parse(exportLibrary({rooms:[makeStored(undefined,'older-custom')],folders:[]},defaultColors));
  backup.maps[0].definition = definition;
  assert.deepEqual(readLibraryBackup(JSON.stringify(backup)).rooms[0].definition.bots,[passive]);
});
