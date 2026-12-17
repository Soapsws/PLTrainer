import { validateRoom, type RoomDefinition } from '../domain/model.ts';
import { makeStored } from './repository.ts';
import type { MapLibrary } from './folders.ts';
import wallStakeTrace from './prebuilt/4-direction-wall-stake-trace.json' with {type:'json'};
import corridorNavigation from './prebuilt/corridor-navigation-1.json' with {type:'json'};
import smallCanvasFastLine from './prebuilt/small-canvas-fast-line.json' with {type:'json'};
import hotspotGrid from './prebuilt/hotspot-grid.json' with {type:'json'};

const folder = {id:'prebuilt-maps',name:'Pre-Built Maps'};

export type PrebuiltMap = {id:string; definition:RoomDefinition};

// Keep IDs stable once published. New entries are installed independently.
export const prebuiltMaps:readonly PrebuiltMap[] = [
  {id:'prebuilt:4-direction-wall-stake-trace',definition:validateRoom(wallStakeTrace)},
  {id:'prebuilt:corridor-navigation-1',definition:validateRoom(corridorNavigation)},
  {id:'prebuilt:small-canvas-fast-line',definition:validateRoom(smallCanvasFastLine)},
  {id:'prebuilt:hotspot-grid',definition:validateRoom(hotspotGrid)},
];

export function installPrebuiltMaps(library:MapLibrary, pack=prebuiltMaps):MapLibrary {
  const installed = new Set(library.installedPrebuiltMaps);
  const pending = pack.filter(map=>!installed.has(map.id));
  if (!pending.length) return library;

  const existing = new Set(library.rooms.map(map=>map.id));
  const additions = pending.filter(map=>!existing.has(map.id))
    .map(map=>({...makeStored(map.definition,map.id),folderId:folder.id}));
  const folders = additions.length && !library.folders.some(item=>item.id===folder.id)
    ? [...library.folders,folder] : library.folders;

  return {
    rooms:[...library.rooms,...additions],
    folders,
    installedPrebuiltMaps:[...installed,...pending.map(map=>map.id)],
  };
}
