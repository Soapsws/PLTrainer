import { modeFor, newRoom, readSavedRoomDefinition, validateRoom, type StoredRoom } from '../domain/model.ts';

import { readFolders, readInstalledPrebuiltMaps, type MapLibrary } from './folders.ts';
import { readPersonalBest } from './personal-best.ts';
import { loadColors, migrateWallColors, readColorOverrides } from '../rendering/colors.ts';

const KEY = 'vector-movement-rooms-v1';
const libraryVersion = 6;

function legacyStartingScore(config?: { startingScore?: number; startingLength?: number }) {
  if (config?.startingScore !== undefined) return config.startingScore;
  const length = config?.startingLength;
  if (typeof length !== 'number') return undefined;
  // A legacy starting length included the initial two-unit body.
  return Number.isFinite(length) && length >= .5 && length <= 200 ? Math.max(0,length-2) / .3 * 10 : NaN;
}

export function loadLibrary(): MapLibrary {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {rooms:[],folders:[]};
    const saved = JSON.parse(raw);
    const legacy = Array.isArray(saved);
    const version = saved?.version;
    const list = legacy ? saved : [2,3,4,5,libraryVersion].includes(version) ? saved.rooms : null;
    if (!Array.isArray(list)) throw new Error();
    const folders = readFolders(saved.folders);
    const folderIds = new Set(folders.map(folder=>folder.id));
    const legacyColors = legacy || version<5 ? loadColors() : undefined;
    const rooms:StoredRoom[] = list.map(room => {
      const startingScore = room.definition?.startingScore === undefined
        ? legacyStartingScore(room.local.config)
        : room.definition.startingScore;
      const latencyMs = room.definition?.latencyMs === undefined ? room.local.config?.latencyMs : room.definition.latencyMs;
      const definition = readSavedRoomDefinition({...room.definition,startingScore,latencyMs});
      const mode = modeFor(definition);
      const colors = readColorOverrides(room.local.colors);
      if (legacyColors) migrateWallColors(definition,{...legacyColors,...colors});
      delete colors.wall;
      const personalBest = version===libraryVersion ? readPersonalBest(room.local.personalBest,mode) : undefined;
      return {
        id: String(room.id),
        ...(folderIds.has(room.folderId) ? {folderId:room.folderId} : {}),
        definition,
        local: {
          lastDeath: room.local.lastDeath ?? null,
          starred: room.local.starred === true,
          ...(Object.keys(colors).length ? {colors} : {}),
          ...(personalBest ? {personalBest} : {}),
        },
      };
    });
    const installedPrebuiltMaps = readInstalledPrebuiltMaps(saved.installedPrebuiltMaps);
    const library = {rooms,folders,...(installedPrebuiltMaps && {installedPrebuiltMaps})};
    if (version!==libraryVersion) {
      // The record reset is safe to retry on load if browser storage cannot be written.
      try { saveLibrary(library); } catch { /* Keep the loaded maps available. */ }
    }
    return library;
  } catch {
    throw new Error('Saved maps could not be read. Existing browser data was left untouched.');
  }
}

export function saveLibrary({rooms,folders,installedPrebuiltMaps}: MapLibrary) {
  try {
    localStorage.setItem(KEY, JSON.stringify({version:libraryVersion,rooms,folders,installedPrebuiltMaps}));
  } catch {
    throw new Error('Browser storage is unavailable or full. Changes are not saved.');
  }
}

export function makeStored(definition = newRoom(), id: string = crypto.randomUUID()): StoredRoom {
  return {id, definition: validateRoom(definition), local: {lastDeath: null}};
}
