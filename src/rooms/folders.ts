import type { StoredRoom } from '../domain/model.ts';

export type MapFolder = {id:string; name:string; parentId?:string};
export type MapLibrary = {rooms:StoredRoom[]; folders:MapFolder[]; installedPrebuiltMaps?:string[]};
export const maxFolderNameLength = 60;

export function readFolders(value:unknown = []):MapFolder[] {
  if (!Array.isArray(value)) throw new Error('Invalid folders.');
  const ids = new Set<string>();
  const folders:MapFolder[] = value.map(folder=>{
    if (!folder || typeof folder.id !== 'string' || !folder.id.trim() || ids.has(folder.id) ||
        typeof folder.name !== 'string' || !folder.name.trim() || folder.name.length > maxFolderNameLength) {
      throw new Error('Invalid or duplicate folder.');
    }
    ids.add(folder.id);
    const {parentId} = folder;
    if (parentId!==undefined && (typeof parentId!=='string' || !parentId.trim())) {
      throw new Error('Invalid parent folder.');
    }
    return {id:folder.id,name:folder.name.trim(),...(parentId!==undefined && {parentId})};
  });
  const parents = new Map(folders.map(folder=>[folder.id,folder.parentId]));
  const checked = new Set<string>();
  for (const folder of folders) {
    const path = new Set<string>();
    for (let id:string|undefined = folder.id; id!==undefined && !checked.has(id); id=parents.get(id)) {
      if (!parents.has(id)) throw new Error('Unknown parent folder.');
      if (path.has(id)) throw new Error('Circular folder nesting.');
      path.add(id);
    }
    for (const id of path) checked.add(id);
  }
  return folders;
}

export function groupFolders(folders:MapFolder[]) {
  const byParent = new Map<string|undefined,MapFolder[]>();
  for (const folder of folders) {
    const siblings = byParent.get(folder.parentId);
    if (siblings) siblings.push(folder);
    else byParent.set(folder.parentId,[folder]);
  }
  return byParent;
}

export function readInstalledPrebuiltMaps(value:unknown):string[]|undefined {
  return Array.isArray(value) ? value.filter((id):id is string=>typeof id==='string') : undefined;
}

export function removeFolder(library:MapLibrary, id:string):MapLibrary {
  const parentId = library.folders.find(folder=>folder.id===id)?.parentId;
  return {
    ...library,
    folders:library.folders.filter(folder=>folder.id!==id)
      .map(folder=>folder.parentId===id ? {...folder,parentId} : folder),
    rooms:library.rooms.map(room=>room.folderId===id ? {...room,folderId:parentId} : room),
  };
}
