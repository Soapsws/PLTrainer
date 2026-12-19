import { modeFor, newRoom, readSavedRoomDefinition, validateRoom, type StoredRoom } from '../domain/model.ts';

import { readFolders, readInstalledPrebuiltMaps, type MapLibrary } from './folders.ts';
import { readPersonalBest } from './personal-best.ts';
import { loadColors, migrateWallColors, readColorOverrides } from '../rendering/colors.ts';

const KEY = 'vector-movement-rooms-v1';
const libraryVersion = 5;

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
    const list = legacy ? saved : [2,3,4,libraryVersion].includes(version) ? saved.rooms : null;
    if (!Array.isArray(list)) throw new Error();
    const folders = readFolders(saved.folders);
    const folderIds = new Set(folders.map(folder=>folder.id));
    const legacyColors = version!==libraryVersion ? loadColors() : undefined;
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
      // Older Tracer scores used a different matcher. Older records from the removed
      // physics profile also cannot be used for the current rules.
      const previousBest = version >= 4 ? room.local.personalBest
        : mode !== 'tracer' ? room.local.personalBests?.['calibrated-rubbing-v1'] : undefined;
      const personalBest = readPersonalBest(previousBest,mode);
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
    return {rooms,folders,...(installedPrebuiltMaps && {installedPrebuiltMaps})};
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
