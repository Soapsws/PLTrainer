import { dalraeWorldCandidates, referenceScoreForLength } from '../physics/reference.ts';
import { defaultConfig, modeFor, newRoom, validateRoom, validateConfig, type RunConfig, type StoredRoom } from '../domain/model.ts';

import { mapTemplates, modePracticeMaps } from './templates.ts';
import { readPersonalBest } from './personal-best.ts';

const KEY = 'vector-movement-rooms-v1';
const libraryVersion = 2;

function addModePracticeMaps(rooms: StoredRoom[]): StoredRoom[] {
  return [...rooms, ...modePracticeMaps
    .filter(map=>!rooms.some(room=>room.id===map.id))
    .map(map=>makeStored(map.definition,map.id))];
}

function loadConfig(config: RunConfig & { startingLength?: number }): RunConfig {
  if (config.startingScore === undefined && typeof config.startingLength === 'number') {
    const length = config.startingLength;
    const validLegacyLength = Number.isFinite(length) && length >= .5 && length <= 200;
    const score = validLegacyLength
      ? referenceScoreForLength(Math.max(dalraeWorldCandidates.defaultLength, length))
      : NaN;
    return validateConfig({startingScore: score, latencyMs: config.latencyMs});
  }
  return validateConfig(config);
}

export function loadRooms(): StoredRoom[] {
  const raw = localStorage.getItem(KEY);
  if (!raw) return addModePracticeMaps(mapTemplates.map(template=>makeStored(template.definition)));
  try {
    const saved = JSON.parse(raw);
    const legacy = Array.isArray(saved);
    const list = legacy ? saved : saved?.version === libraryVersion ? saved.rooms : null;
    if (!Array.isArray(list)) throw new Error();
    const rooms = list.map(room => {
      const definition = validateRoom(room.definition);
      const personalBest = readPersonalBest(room.local.personalBest,modeFor(definition));
      return {
        id: String(room.id),
        definition,
        local: {
          config: loadConfig(room.local.config),
          lastDeath: room.local.lastDeath ?? null,
          starred: room.local.starred === true,
          ...(personalBest ? {personalBest} : {}),
        },
      };
    });
    return legacy ? addModePracticeMaps(rooms) : rooms;
  } catch {
    throw new Error('Saved maps could not be read. Existing browser data was left untouched.');
  }
}

export function saveRooms(rooms: StoredRoom[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify({version:libraryVersion,rooms}));
  } catch {
    throw new Error('Browser storage is unavailable or full. Changes are not saved.');
  }
}

export function makeStored(definition = newRoom(), id: string = crypto.randomUUID()): StoredRoom {
  return {id, definition: validateRoom(definition), local: {config: {...defaultConfig}, lastDeath: null}};
}
