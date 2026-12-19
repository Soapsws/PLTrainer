import { validateRoom, type RoomDefinition } from '../domain/model.ts';
import { makeStored } from './repository.ts';
import type { MapLibrary } from './folders.ts';
import wallStakeTrace from './prebuilt/4-direction-wall-stake-trace.json' with {type:'json'};
import corridorNavigation from './prebuilt/corridor-navigation-1.json' with {type:'json'};
import smallCanvasFastLine from './prebuilt/small-canvas-fast-line.json' with {type:'json'};
import hotspotGrid from './prebuilt/hotspot-grid.json' with {type:'json'};
import passiveTargetPractice from './prebuilt/passive-target-practice.json' with {type:'json'};

import looperPractice from './prebuilt/defensive-looper-practice.json' with {type:'json'};

const folder = {id:'prebuilt-maps',name:'Pre-Built Maps'};

type MapLayout = Pick<RoomDefinition,'arena'|'spawn'|'obstacles'|'bots'|'hotspots'>;
export type PrebuiltMap = {id:string; definition:RoomDefinition; previousStartingScore?:number;
  layoutUpdate?:{id:string; previous:readonly MapLayout[]}};
const layoutFor = ({arena,spawn,obstacles,bots,hotspots}:RoomDefinition):MapLayout =>
  ({arena,spawn,obstacles,...(bots!==undefined && {bots}),...(hotspots!==undefined && {hotspots})});
const targetPractice = validateRoom(passiveTargetPractice);
const grid = validateRoom(hotspotGrid);
const originalGrid = {...layoutFor(grid),hotspots:grid.hotspots!.map(spot=>({...spot,
  start:{min:2,max:6.5},repeat:{min:4.8,max:7.2},
}))};
const staggeredGrid = {...layoutFor(grid),hotspots:grid.hotspots!.map(spot=>({...spot,
  start:{min:.75,max:9.75},repeat:{min:2.8,max:9.4},
}))};
const shortRespawnTimings = [
  {start:{min:1.1,max:2.15},warning:{min:.52,max:.78},active:{min:.56,max:.88},repeat:{min:.72,max:1.38}},
  {start:{min:.9,max:2.75},warning:{min:.62,max:.9},active:{min:.54,max:.86},repeat:{min:1.08,max:1.85}},
  {start:{min:1.65,max:3.6},warning:{min:.68,max:1},active:{min:.68,max:1.04},repeat:{min:1.42,max:2.18}},
];
const shortRespawnGrid = {...layoutFor(grid),hotspots:grid.hotspots!.map(spot=>{
  const outerAxes = Number(spot.x<1 || spot.x>3)+Number(spot.y<1 || spot.y>3);
  return {...spot,radius:.515,...shortRespawnTimings[outerAxes]};
})};

// Keep IDs stable once published. New entries are installed independently.
export const prebuiltMaps:readonly PrebuiltMap[] = [
  {id:'prebuilt:4-direction-wall-stake-trace',definition:validateRoom(wallStakeTrace)},
  {id:'prebuilt:corridor-navigation-1',definition:validateRoom(corridorNavigation)},
  {id:'prebuilt:small-canvas-fast-line',definition:validateRoom(smallCanvasFastLine),previousStartingScore:6600},
  {id:'prebuilt:hotspot-grid',definition:grid,layoutUpdate:{id:'slightly-faster-spawns',
    previous:[originalGrid,shortRespawnGrid,staggeredGrid]}},
  {id:'prebuilt:passive-target-practice',definition:targetPractice,layoutUpdate:{id:'obstacle-course',
    previous:[{...layoutFor(targetPractice),obstacles:[],bots:targetPractice.bots!.slice(0,1)}]}},
  {id:'prebuilt:defensive-looper-practice',definition:validateRoom(looperPractice)},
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
    const previous = new Set(layoutUpdate.previous.map(layout=>JSON.stringify(layout)));
    rooms = rooms.map(room=>room.id===id && previous.has(JSON.stringify(layoutFor(room.definition)))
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
