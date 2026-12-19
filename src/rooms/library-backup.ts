import { modeFor, readSavedRoomDefinition, type Point, type StoredRoom } from '../domain/model.ts';
import { readColorOverrides, type Colors } from '../rendering/colors.ts';
import { readFolders, readInstalledPrebuiltMaps, type MapLibrary } from './folders.ts';
import { readPersonalBest } from './personal-best.ts';

const format = 'pltrainer-library';
const version = 2;

export function exportLibrary({rooms,folders,installedPrebuiltMaps}: MapLibrary, baseColors: Colors): string {
  const maps = rooms.map(map => ({
    ...map,
    local: {...map.local, colors: {...baseColors, ...map.local.colors}},
  }));
  return JSON.stringify({format, version, maps, folders, installedPrebuiltMaps}, null, 2) + '\n';
}

function readMap(value: unknown): StoredRoom {
  if (!value || typeof value !== 'object' || !('id' in value) ||
      typeof value.id !== 'string' || !value.id.trim() || !('definition' in value) ||
      !('local' in value) || !value.local || typeof value.local !== 'object' ||
      Array.isArray(value.local)) {
    throw new Error('Missing map ID, definition, or saved state.');
  }

  const definition = readSavedRoomDefinition(value.definition);
  const local = value.local as Record<string, unknown>;
  const personalBest = readPersonalBest(local.personalBest, modeFor(definition));
  if (local.personalBest !== undefined && !personalBest) {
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
      backup.format !== format || !('version' in backup) || (backup.version !== 1 && backup.version !== version) ||
      !('maps' in backup) || !Array.isArray(backup.maps)) {
    throw new Error('Choose a supported PLTrainer library backup.');
  }

  const folders = backup.version === 1 ? [] : readFolders('folders' in backup ? backup.folders : undefined);
  const folderIds = new Set(folders.map(folder=>folder.id));
  const ids = new Set<string>();
  const rooms = backup.maps.map((value, index) => {
    try {
      const map = readMap(value);
      if (ids.has(map.id)) throw new Error('Duplicate map ID.');
      ids.add(map.id);
      if (backup.version === version && 'folderId' in (value as StoredRoom)) {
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
  const folders = [...current.folders];
  const reservedFolderIds = new Set([...current.folders,...incoming.folders].map(folder=>folder.id));
  const folderIds = new Map<string,string>();
  for (const folder of incoming.folders) {
    const existing = current.folders.find(item=>item.id===folder.id);
    if (!existing) folders.push(folder);
    if (existing && existing.name!==folder.name) {
      const id = unusedId(reservedFolderIds);
      folderIds.set(folder.id,id);
      folders.push({...folder,id});
    }
  }

  const ids = new Set([...current.rooms,...incoming.rooms].map(map=>map.id));
  const existing = new Set(current.rooms.map(map=>map.id));
  const added = incoming.rooms.map(map=>{
    const id = existing.has(map.id) ? unusedId(ids) : map.id;
    const folderId = map.folderId && folderIds.get(map.folderId);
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
