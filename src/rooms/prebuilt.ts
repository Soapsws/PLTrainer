import { validateRoom, type RoomDefinition } from '../domain/model.ts';
import { makeStored } from './repository.ts';
import type { MapFolder, MapLibrary } from './folders.ts';
import wallStakeTrace from './prebuilt/4-direction-wall-stake-trace.json' with {type:'json'};
import corridorNavigation from './prebuilt/corridor-navigation-1.json' with {type:'json'};
import smallCanvasFastLine from './prebuilt/small-canvas-fast-line.json' with {type:'json'};
import hotspotGrid from './prebuilt/hotspot-grid.json' with {type:'json'};
import passiveTargetPractice from './prebuilt/passive-target-practice.json' with {type:'json'};

import previousTargetPractice from './prebuilt/passive-target-practice-legacy.json' with {type:'json'};
import pTurn from './prebuilt/p-turn.json' with {type:'json'};
import hugBoostableBody from './prebuilt/hug-boostable-body.json' with {type:'json'};
import layeredGourd from './prebuilt/layered-gourd-guarded-exit.json' with {type:'json'};

const folder = {id:'prebuilt-maps',name:'Pre-Built Maps'};
const packFolders:Record<1|2,MapFolder> = {
  1:{id:'prebuilt-pack-1',name:'Pack 1',parentId:folder.id},
  2:{id:'prebuilt-pack-2',name:'Pack 2',parentId:folder.id},
};
const folderMigration = 'prebuilt:folders:pack-subfolders';
const retiredMap = 'prebuilt:defensive-looper-practice';

type MapLayout = Pick<RoomDefinition,'arena'|'spawn'|'obstacles'|'bots'|'hotspots'>;
type MapDefaults = Pick<RoomDefinition,'startingScore'|'description'>;
export type PrebuiltMap = {id:string; pack:1|2; definition:RoomDefinition; previousStartingScore?:number;
  layoutUpdate?:{id:string; previous:readonly MapLayout[]; previousDefaults?:MapDefaults}};
const layoutFor = ({arena,spawn,obstacles,bots,hotspots}:RoomDefinition):MapLayout =>
  ({arena,spawn,obstacles,...(bots!==undefined && {bots}),...(hotspots!==undefined && {hotspots})});
const targetPractice = validateRoom(passiveTargetPractice);
const oldPractice = validateRoom(previousTargetPractice);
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
  {id:'prebuilt:4-direction-wall-stake-trace',pack:1,definition:validateRoom(wallStakeTrace)},
  {id:'prebuilt:corridor-navigation-1',pack:1,definition:validateRoom(corridorNavigation)},
  {id:'prebuilt:small-canvas-fast-line',pack:1,definition:validateRoom(smallCanvasFastLine),previousStartingScore:6600},
  {id:'prebuilt:hotspot-grid',pack:1,definition:grid,layoutUpdate:{id:'slightly-faster-spawns',
    previous:[originalGrid,shortRespawnGrid,staggeredGrid]}},
  {id:'prebuilt:passive-target-practice',pack:2,definition:targetPractice,layoutUpdate:{id:'pack-2-practice',
    previous:[layoutFor(oldPractice),{...layoutFor(oldPractice),obstacles:[],bots:oldPractice.bots!.slice(0,1)}],
    previousDefaults:{startingScore:oldPractice.startingScore,description:oldPractice.description}}},
  {id:'prebuilt:p-turn',pack:2,definition:validateRoom(pTurn)},
  {id:'prebuilt:hug-boostable-body',pack:2,definition:validateRoom(hugBoostableBody)},
  {id:'prebuilt:layered-gourd-guarded-exit',pack:2,definition:validateRoom(layeredGourd)},
];

export function installPrebuiltMaps(library:MapLibrary, pack=prebuiltMaps):MapLibrary {
  const installed = new Set(library.installedPrebuiltMaps);
  const installedCount = installed.size;
  const pending = pack.filter(map=>!installed.has(map.id));
  let rooms = library.rooms.some(room=>room.id===retiredMap) ? library.rooms.filter(room=>room.id!==retiredMap) : library.rooms;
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
    rooms = rooms.map(room=>{
      if (room.id!==id || !previous.has(JSON.stringify(layoutFor(room.definition)))) return room;
      const next = {...room.definition,...layoutFor(definition)};
      const defaults = layoutUpdate.previousDefaults;
      if (defaults) {
        if (room.definition.startingScore===defaults.startingScore) next.startingScore = definition.startingScore;
        if (room.definition.description===defaults.description) next.description = definition.description;
      }
      return {...room,definition:next};
    });
  }
  if (!installed.has(folderMigration)) {
    const packs = new Map(pack.map(map=>[map.id,map.pack]));
    rooms = rooms.map(room=>{
      const group = packs.get(room.id);
      return group && room.folderId===folder.id ? {...room,folderId:packFolders[group].id} : room;
    });
    installed.add(folderMigration);
  }
  if (!pending.length && installed.size===installedCount && rooms===library.rooms) return library;

  const existing = new Set(rooms.map(map=>map.id));
  rooms = [...rooms,...pending.filter(map=>!existing.has(map.id))
    .map(map=>({...makeStored(map.definition,map.id),folderId:packFolders[map.pack].id}))];
  const groupIds = new Set(rooms.map(room=>room.folderId));
  const neededPacks = Object.values(packFolders).filter(group=>groupIds.has(group.id));
  const folders = neededPacks.length
    ? [...library.folders,...[folder,...neededPacks].filter(group=>!library.folders.some(item=>item.id===group.id))]
    : library.folders;

  return {
    rooms,
    folders,
    installedPrebuiltMaps:[...installed,...pending.map(map=>map.id)],
  };
}
