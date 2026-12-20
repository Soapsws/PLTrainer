import { modeFor, readSavedRoomDefinition, type Point, type StoredRoom } from '../domain/model.ts';
import { migrateWallColors, readColorOverrides, type Colors } from '../rendering/colors.ts';
import { groupFolders, readFolders, readInstalledPrebuiltMaps, type MapFolder, type MapLibrary } from './folders.ts';
import { readPersonalBest } from './personal-best.ts';

const format = 'pltrainer-library';
const version = 5;

export function exportLibrary({rooms,folders,installedPrebuiltMaps}: MapLibrary, baseColors: Colors): string {
  const maps = rooms.map(map => {
    const colors = {...baseColors,...map.local.colors};
    const {wall:_,...mapColors} = colors;
    return {...map,local:{...map.local,colors:mapColors}};
  });
  return JSON.stringify({format, version, maps, folders, installedPrebuiltMaps}, null, 2) + '\n';
}

function readMap(value: unknown, restoreRecords:boolean): StoredRoom {
  if (!value || typeof value !== 'object' || !('id' in value) ||
      typeof value.id !== 'string' || !value.id.trim() || !('definition' in value) ||
      !('local' in value) || !value.local || typeof value.local !== 'object' ||
      Array.isArray(value.local)) {
    throw new Error('Missing map ID, definition, or saved state.');
  }

  const definition = readSavedRoomDefinition(value.definition);
  const local = value.local as Record<string, unknown>;
  const personalBest = restoreRecords ? readPersonalBest(local.personalBest, modeFor(definition)) : undefined;
  if (restoreRecords && local.personalBest !== undefined && !personalBest) {
    throw new Error('Invalid personal best.');
  }
  if (local.starred !== undefined && typeof local.starred !== 'boolean') {
    throw new Error('Invalid star status.');
  }
  const colors = readColorOverrides(local.colors);
  if (local.colors !== undefined && (!local.colors || typeof local.colors !== 'object' ||
      Array.isArray(local.colors) || Object.keys(colors).length !== Object.keys(local.colors).length)) {
    throw new Error('Invalid map colors.');
  }

  let lastDeath: Point | null = null;
  if (local.lastDeath !== null) {
    const point = local.lastDeath as Partial<Point> | undefined;
    if (typeof point?.x !== 'number' || !Number.isFinite(point.x) ||
        typeof point?.y !== 'number' || !Number.isFinite(point.y)) {
      throw new Error('Invalid crash point.');
    }
    lastDeath = {x: point.x, y: point.y};
  }

  return {
    id: value.id,
    definition,
    local: {lastDeath, starred: local.starred === true, personalBest, colors},
  };
}

export function readLibraryBackup(text: string): MapLibrary {
  let backup: unknown;
  try {
    backup = JSON.parse(text);
  } catch {
    throw new Error('The backup file is not valid JSON.');
  }
  if (!backup || typeof backup !== 'object' || !('format' in backup) ||
      backup.format !== format || !('version' in backup) ||
      (backup.version !== 1 && backup.version !== 2 && backup.version !== 3 && backup.version !== 4 && backup.version !== version) ||
      !('maps' in backup) || !Array.isArray(backup.maps)) {
    throw new Error('Choose a supported PLTrainer library backup.');
  }

  const folders = backup.version === 1 ? [] : readFolders('folders' in backup ? backup.folders : undefined);
  const folderIds = new Set(folders.map(folder=>folder.id));
  const ids = new Set<string>();
  const backupVersion = backup.version;
  const rooms = backup.maps.map((value, index) => {
    try {
      const map = readMap(value,backupVersion===version);
      if (backupVersion<4) migrateWallColors(map.definition,map.local.colors ?? {});
      delete map.local.colors?.wall;
      if (ids.has(map.id)) throw new Error('Duplicate map ID.');
      ids.add(map.id);
      if (backup.version !== 1 && 'folderId' in (value as StoredRoom)) {
        const {folderId} = value as StoredRoom;
        if (!folderId || !folderIds.has(folderId)) throw new Error('Unknown folder.');
        map.folderId = folderId;
      }
      return map;
    } catch (error) {
      throw new Error(`Map ${index + 1}: ${(error as Error).message}`);
    }
  });
  const installedPrebuiltMaps = readInstalledPrebuiltMaps('installedPrebuiltMaps' in backup ? backup.installedPrebuiltMaps : undefined);
  return {rooms,folders,...(installedPrebuiltMaps && {installedPrebuiltMaps})};
}

export function mergeLibraries(current:MapLibrary, incoming:MapLibrary):MapLibrary {
  const currentFolders = new Map(current.folders.map(folder=>[folder.id,folder]));
  const reservedFolderIds = new Set([...current.folders,...incoming.folders].map(folder=>folder.id));
  const resolvedFolders = new Map<string,MapFolder>();
  const byParent = groupFolders(incoming.folders);
  const pending = [...(byParent.get(undefined) ?? [])];
  // Resolve parents before children so a renamed or moved folder can retain its
  // imported subtree even when the backup lists its children first.
  for (const folder of pending) {
    const parentId = folder.parentId && resolvedFolders.get(folder.parentId)!.id;
    const existing = currentFolders.get(folder.id);
    const id = existing && (existing.name!==folder.name || existing.parentId!==parentId)
      ? unusedId(reservedFolderIds) : folder.id;
    resolvedFolders.set(folder.id,{id,name:folder.name,...(parentId && {parentId})});
    for (const child of byParent.get(folder.id) ?? []) pending.push(child);
  }
  const folders = [...current.folders,...incoming.folders.map(folder=>resolvedFolders.get(folder.id)!)
    .filter(folder=>!currentFolders.has(folder.id))];

  const ids = new Set([...current.rooms,...incoming.rooms].map(map=>map.id));
  const existing = new Set(current.rooms.map(map=>map.id));
  const added = incoming.rooms.map(map=>{
    const id = existing.has(map.id) ? unusedId(ids) : map.id;
    const folderId = map.folderId && resolvedFolders.get(map.folderId)?.id;
    return {...map,id,...(folderId ? {folderId} : {})};
  });
  const installedPrebuiltMaps = [...new Set([...(current.installedPrebuiltMaps ?? []),...(incoming.installedPrebuiltMaps ?? [])])];
  return {rooms:[...current.rooms,...added],folders,...(installedPrebuiltMaps.length ? {installedPrebuiltMaps} : {})};
}

function unusedId(ids:Set<string>):string {
  let id: string = crypto.randomUUID();
  while (ids.has(id)) id = crypto.randomUUID();
  ids.add(id);
  return id;
}
