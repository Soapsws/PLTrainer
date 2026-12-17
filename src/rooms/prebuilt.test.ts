import test from 'node:test';
import assert from 'node:assert/strict';
import { modeFor } from '../domain/model.ts';
import { defaultColors } from '../rendering/colors.ts';
import { removeFolder, type MapLibrary } from './folders.ts';
import { exportLibrary, mergeLibraries, readLibraryBackup } from './library-backup.ts';
import { installPrebuiltMaps, prebuiltMaps } from './prebuilt.ts';
import { loadLibrary, makeStored, saveLibrary } from './repository.ts';

test('a new and an existing library both get the released Tracer map once', () => {
  const fresh = installPrebuiltMaps({rooms:[],folders:[]});
  const [bundled] = fresh.rooms;
  assert.equal(bundled.definition.name,'4-Direction Wall Stake Trace');
  assert.equal(modeFor(bundled.definition),'tracer');
  assert.equal(fresh.folders.find(folder=>folder.id===bundled.folderId)?.name,'Pre-Built Maps');
  assert.equal(installPrebuiltMaps(fresh),fresh);

  const personal = makeStored(undefined,'personal');
  const existing = installPrebuiltMaps({rooms:[personal],folders:[]});
  assert.equal(existing.rooms[0],personal);
  assert.equal(existing.rooms[1].id,bundled.id);
});

test('a later pack adds only its new maps and preserves changes to earlier maps', () => {
  const seeded = installPrebuiltMaps({rooms:[],folders:[]});
  const current = removeFolder(seeded,seeded.folders[0].id);
  const edited = {...current.rooms[0],definition:{...current.rooms[0].definition,name:'My trace'}};
  const later = {id:'prebuilt:test-next-release',definition:prebuiltMaps[0].definition};
  const updated = installPrebuiltMaps({...current,rooms:[edited]},[...prebuiltMaps,later]);
  assert.equal(updated.rooms[0],edited);
  assert.equal(updated.rooms[0].folderId,undefined);
  assert.equal(updated.rooms[1].id,later.id);
  assert.equal(updated.folders.find(folder=>folder.id===updated.rooms[1].folderId)?.name,'Pre-Built Maps');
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
