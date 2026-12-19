import { validateRoom, type RoomDefinition } from '../domain/model.ts';
import { makeStored } from './repository.ts';
import type { MapLibrary } from './folders.ts';
import wallStakeTrace from './prebuilt/4-direction-wall-stake-trace.json' with {type:'json'};
import corridorNavigation from './prebuilt/corridor-navigation-1.json' with {type:'json'};
import smallCanvasFastLine from './prebuilt/small-canvas-fast-line.json' with {type:'json'};
import hotspotGrid from './prebuilt/hotspot-grid.json' with {type:'json'};
import passiveTargetPractice from './prebuilt/passive-target-practice.json' with {type:'json'};

const folder = {id:'prebuilt-maps',name:'Pre-Built Maps'};

type MapLayout = Pick<RoomDefinition,'arena'|'spawn'|'obstacles'|'passiveTargets'|'hotspots'>;
export type PrebuiltMap = {id:string; definition:RoomDefinition; previousStartingScore?:number;
  layoutUpdate?:{id:string; previous:MapLayout}};
const layoutFor = ({arena,spawn,obstacles,passiveTargets,hotspots}:RoomDefinition):MapLayout =>
  ({arena,spawn,obstacles,...(passiveTargets!==undefined && {passiveTargets}),...(hotspots!==undefined && {hotspots})});
const targetPractice = validateRoom(passiveTargetPractice);
const grid = validateRoom(hotspotGrid);

// Keep IDs stable once published. New entries are installed independently.
export const prebuiltMaps:readonly PrebuiltMap[] = [
  {id:'prebuilt:4-direction-wall-stake-trace',definition:validateRoom(wallStakeTrace)},
  {id:'prebuilt:corridor-navigation-1',definition:validateRoom(corridorNavigation)},
  {id:'prebuilt:small-canvas-fast-line',definition:validateRoom(smallCanvasFastLine),previousStartingScore:6600},
  {id:'prebuilt:hotspot-grid',definition:grid,layoutUpdate:{id:'short-respawn-grid',previous:{
    ...layoutFor(grid),
    hotspots:grid.hotspots!.map(spot=>({...spot,radius:.4968530131128774,
      start:{min:2,max:6.5},warning:{min:.85,max:1.35},active:{min:.35,max:.65},repeat:{min:4.8,max:7.2}})),
  }}},
  {id:'prebuilt:passive-target-practice',definition:targetPractice,layoutUpdate:{id:'obstacle-course',
    previous:{...layoutFor(targetPractice),obstacles:[],passiveTargets:targetPractice.passiveTargets!.slice(0,1)}}},
];

export function installPrebuiltMaps(library:MapLibrary, pack=prebuiltMaps):MapLibrary {
  const installed = new Set(library.installedPrebuiltMaps);
  const installedCount = installed.size;
  const pending = pack.filter(map=>!installed.has(map.id));
  let rooms = library.rooms;
  for (const {id,definition,previousStartingScore} of pack) {
    if (previousStartingScore===undefined) continue;
    // Store the migration alongside installations so it also survives a library backup.
    const update = `${id}:starting-score:${definition.startingScore}`;
    if (installed.has(update)) continue;
    installed.add(update);
    rooms = rooms.map(room=>room.id===id && room.definition.startingScore===previousStartingScore
      ? {...room,definition:{...room.definition,startingScore:definition.startingScore}} : room);
  }
  for (const {id,definition,layoutUpdate} of pack) {
    if (!layoutUpdate) continue;
    const update = `${id}:layout:${layoutUpdate.id}`;
    if (installed.has(update)) continue;
    installed.add(update);
    const previous = JSON.stringify(layoutUpdate.previous);
    rooms = rooms.map(room=>room.id===id && JSON.stringify(layoutFor(room.definition))===previous
      ? {...room,definition:{...room.definition,...layoutFor(definition)}} : room);
  }
  if (!pending.length && installed.size===installedCount) return library;

  const existing = new Set(library.rooms.map(map=>map.id));
  const additions = pending.filter(map=>!existing.has(map.id))
    .map(map=>({...makeStored(map.definition,map.id),folderId:folder.id}));
  const folders = additions.length && !library.folders.some(item=>item.id===folder.id)
    ? [...library.folders,folder] : library.folders;

  return {
    rooms:[...rooms,...additions],
    folders,
    installedPrebuiltMaps:[...installed,...pending.map(map=>map.id)],
  };
}
