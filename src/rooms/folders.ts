import type { StoredRoom } from '../domain/model.ts';

export type MapFolder = {id:string; name:string};
export type MapLibrary = {rooms:StoredRoom[]; folders:MapFolder[]};
export const maxFolderNameLength = 60;

export function readFolders(value:unknown = []):MapFolder[] {
  if (!Array.isArray(value)) throw new Error('Invalid folders.');
  const ids = new Set<string>();
  return value.map(folder=>{
    if (!folder || typeof folder.id !== 'string' || !folder.id.trim() || ids.has(folder.id) ||
        typeof folder.name !== 'string' || !folder.name.trim() || folder.name.length > maxFolderNameLength) {
      throw new Error('Invalid or duplicate folder.');
    }
    ids.add(folder.id);
    return {id:folder.id,name:folder.name.trim()};
  });
}

export function removeFolder(library:MapLibrary, id:string):MapLibrary {
  return {
    folders:library.folders.filter(folder=>folder.id!==id),
    rooms:library.rooms.map(room=>room.folderId===id ? {...room,folderId:undefined} : room),
  };
}
