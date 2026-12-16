import { dalraeWorldCandidates, referenceScoreForLength } from '../physics/reference.ts';
import { defaultConfig, newRoom, validateRoom, validateConfig, type RunConfig, type StoredRoom } from '../domain/model.ts';

import { mapTemplates } from './templates.ts';

const KEY = 'vector-movement-rooms-v1';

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
  if (!raw) return mapTemplates.map(template=>makeStored(template.definition));
  try {
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) throw new Error();
    return list.map(room => ({
      id: String(room.id),
      definition: validateRoom(room.definition),
      local: {
        config: loadConfig(room.local.config),
        lastDeath: room.local.lastDeath ?? null,
      },
    }));
  } catch {
    throw new Error('Saved maps could not be read. Existing browser data was left untouched.');
  }
}

export function saveRooms(rooms: StoredRoom[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(rooms));
  } catch {
    throw new Error('Browser storage is unavailable or full. Changes are not saved.');
  }
}

export function makeStored(definition = newRoom()): StoredRoom {
  return {id: crypto.randomUUID(), definition: validateRoom(definition), local: {config: {...defaultConfig}, lastDeath: null}};
}
