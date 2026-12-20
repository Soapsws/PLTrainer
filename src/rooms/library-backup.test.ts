import assert from 'node:assert/strict';
import test from 'node:test';
import { newRoom, type PersonalBest, type StoredRoom } from '../domain/model.ts';
import { defaultColors } from '../rendering/colors.ts';
import { exportLibrary, mergeLibraries, readLibraryBackup } from './library-backup.ts';
import { makeStored, loadLibrary, saveLibrary } from './repository.ts';

function sampleMap(best: PersonalBest): StoredRoom {
  const definition = {
    ...newRoom(best.mode),
    mode: best.mode,
    startingScore: 1200,
    latencyMs: 30,
    speedMultiplier: 1.25,
    goal: best.mode === 'navigation' ? {x:35,y:5,width:2,height:2} : null,
    ...(best.mode === 'tracer' ? {trace:[{x:5,y:14},{x:12,y:14}]} : {}),
  };
  const map = makeStored(definition, best.mode);
  map.local = {starred: true, personalBest: best, colors: {body:'#ff8866'}, lastDeath: {x:14,y:14}};
  return map;
}

test('library backup restores descriptions, records, settings, stars and colors in fresh storage', () => {
  const maps = [
    sampleMap({mode:'navigation'}),
    sampleMap({mode:'tracer',accuracy:98.75}),
    sampleMap({mode:'survival',seconds:21.5}),
  ];
  maps[0].definition.description = 'Practice a tight first turn.\nThen take the inside line.';
  const {wall:_,...mapColors} = {...defaultColors,wallBorder:'#aa44ff'};
  const palette = {...defaultColors,...mapColors};
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const device = new Map<string,string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable:true,
    value:{getItem:(key:string)=>device.get(key),setItem:(key:string,value:string)=>device.set(key,value)},
  });

  try {
    assert.deepEqual(loadLibrary().rooms, []);
    const restored = readLibraryBackup(exportLibrary({rooms:maps,folders:[]},palette));
    saveLibrary(mergeLibraries(loadLibrary(),restored));
    assert.deepEqual(loadLibrary().rooms, maps.map(map => ({
      ...map,
      local:{...map.local,colors:{...mapColors,...map.local.colors}},
    })));
  } finally {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete (globalThis as Partial<typeof globalThis>).localStorage;
  }
});

test('conflicting IDs retain both copies with their own records and colors', () => {
  const local = sampleMap({mode:'survival',seconds:25});
  const backup = sampleMap({mode:'survival',seconds:40});
  const [existing, added] = mergeLibraries({rooms:[local],folders:[]}, {rooms:[backup],folders:[]}).rooms;
  assert.equal(existing, local);
  assert.notEqual(added.id, existing.id);
  assert.deepEqual(added.local, backup.local);
});

test('pre-reset backups still restore maps, folders and settings without reviving records',()=>{
  const folder = {id:'test',name:'Practice'};
  const maps = [sampleMap({mode:'navigation'}),sampleMap({mode:'tracer',accuracy:99,scoringVersion:8}),
    sampleMap({mode:'survival',seconds:40})].map(map=>({...map,folderId:folder.id}));
  const backup = JSON.parse(exportLibrary({rooms:maps,folders:[folder]},defaultColors));
  backup.version = 4;
  const restored = readLibraryBackup(JSON.stringify(backup));
  assert.deepEqual(restored.folders,[folder]);
  assert.deepEqual(restored.rooms.map(map=>map.definition),maps.map(map=>map.definition));
  assert.ok(restored.rooms.every(map=>map.folderId===folder.id && map.local.starred && map.local.personalBest===undefined));
});

test('invalid backups reject the whole file and map JSON stays separate', () => {
  const valid = sampleMap({mode:'tracer',accuracy:99});
  const invalid = {...sampleMap({mode:'survival',seconds:22}),local:{lastDeath:null,colors:{wallBorder:'bad'}}};
  assert.throws(()=>readLibraryBackup(exportLibrary({rooms:[valid,invalid],folders:[]},defaultColors)), /Map 2: Invalid map colors/);
  assert.throws(()=>readLibraryBackup(exportLibrary({rooms:[valid,valid],folders:[]},defaultColors)), /Duplicate map ID/);
  assert.throws(()=>readLibraryBackup(JSON.stringify(valid.definition)), /library backup/);
});

test('folder backups restore membership and empty folders alongside existing folders', () => {
  const folder = {id:'practice',name:'Practice'};
  const empty = {id:'empty',name:'Later'};
  const map = {...sampleMap({mode:'survival',seconds:15}),folderId:folder.id};
  const current = {rooms:[],folders:[{...folder,name:'My maps'}]};
  const backup = readLibraryBackup(exportLibrary({rooms:[map],folders:[folder,empty]},defaultColors));
  const merged = mergeLibraries(current,backup);
  assert.equal(merged.folders.length,3);
  assert.equal(merged.folders[0].name,'My maps');
  assert.deepEqual(merged.folders[2],empty);
  assert.notEqual(merged.rooms[0].folderId,folder.id);
  assert.equal(merged.rooms[0].folderId,merged.folders[1].id);

  const legacy = JSON.parse(exportLibrary({rooms:[map],folders:[folder]},defaultColors));
  legacy.version = 2;
  assert.equal(readLibraryBackup(JSON.stringify(legacy)).rooms[0].folderId,folder.id);
  legacy.version = 1;
  delete legacy.folders;
  delete legacy.maps[0].folderId;
  assert.equal(readLibraryBackup(JSON.stringify(legacy)).rooms[0].folderId,undefined);
});

test('nested backups remap descendants and maps when their ancestor conflicts', () => {
  const parent = {id:'practice',name:'Practice'};
  const child = {id:'routes',name:'Routes',parentId:parent.id};
  const leaf = {id:'short',name:'Short',parentId:child.id};
  const map = {...sampleMap({mode:'tracer',accuracy:99}),folderId:leaf.id};
  const current = {rooms:[],folders:[{...parent,name:'My practice'},child]};
  const backup = readLibraryBackup(exportLibrary({rooms:[map],folders:[leaf,child,parent]},defaultColors));
  const merged = mergeLibraries(current,backup);
  const [, , importedLeaf, importedChild, importedParent] = merged.folders;
  assert.notEqual(importedParent.id,parent.id);
  assert.notEqual(importedChild.id,child.id);
  assert.equal(importedChild.parentId,importedParent.id);
  assert.equal(importedLeaf.parentId,importedChild.id);
  assert.equal(merged.rooms[0].folderId,importedLeaf.id);
});

test('nested backups reject missing parents and cycles', () => {
  const a = {id:'a',name:'A',parentId:'b'};
  const b = {id:'b',name:'B',parentId:'a'};
  assert.throws(()=>readLibraryBackup(exportLibrary({rooms:[],folders:[a]},defaultColors)), /Unknown parent folder/);
  assert.throws(()=>readLibraryBackup(exportLibrary({rooms:[],folders:[a,b]},defaultColors)), /Circular folder nesting/);
});

test('legacy wall colors migrate to objects while current backups preserve object styles and player layer', () => {
  const map = sampleMap({mode:'tracer',accuracy:99});
  map.definition.playerLayer = 'below';
  map.definition.obstacles[1] = {...map.definition.obstacles[1],kind:'snake-segment',height:.16,tracerColor:'#765432'};
  const backup = JSON.parse(exportLibrary({rooms:[map],folders:[]},defaultColors));
  backup.version = 3;
  backup.maps[0].local.colors.wall = '#112233';
  backup.maps[0].local.colors.wallBorder = '#abcdef';
  const library = readLibraryBackup(JSON.stringify(backup));
  const [restored] = library.rooms;
  assert.deepEqual(restored.definition.obstacles,[{...map.definition.obstacles[0],color:'#112233',borderColor:'#abcdef'},
    map.definition.obstacles[1]]);
  assert.equal(restored.definition.playerLayer,'below');
  assert.equal(restored.local.colors?.wall,undefined);
  assert.deepEqual(readLibraryBackup(exportLibrary(library,defaultColors)).rooms[0].definition,restored.definition);
});
