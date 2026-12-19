import { isHexColor, type Obstacle, type RoomDefinition } from '../domain/model.ts';

export const defaultColors = {
  body: '#65f4d5',
  tracer: '#ff3030',
  tracerHead: '#ffca00',
  wall: '#07343d',
  wallBorder: '#b3f9ff',
  endpoint: '#a3edb5',
  targetPath: '#adadff',
  traveledPath: '#ffd16f',
  hotspotWarning: '#ffc082',
  hotspotActive: '#ff6879',
};

export type Colors = typeof defaultColors;
export const defaultSegmentColors = {color:'#ff9b72',tracerColor:'#fff0e2'};

export function obstacleColor(wall:Obstacle,key:'color'|'borderColor'|'tracerColor'):string {
  if (key==='borderColor') return wall.borderColor ?? defaultColors.wallBorder;
  if (key==='tracerColor') return wall.tracerColor ?? defaultSegmentColors.tracerColor;
  return wall.color ?? (wall.kind==='snake-segment' ? defaultSegmentColors.color : defaultColors.wall);
}

export function migrateWallColors(definition:RoomDefinition,colors:Partial<Colors>) {
  const {wall,wallBorder} = colors;
  const fill = wall && wall!==defaultColors.wall ? wall : undefined;
  const border = wallBorder && wallBorder!==defaultColors.wallBorder ? wallBorder : undefined;
  if (!fill && !border) return;
  definition.obstacles = definition.obstacles.map(obstacle=>obstacle.kind==='snake-segment' ? obstacle : {
    ...obstacle,
    ...(fill && obstacle.color===undefined && {color:fill}),
    ...(border && obstacle.borderColor===undefined && {borderColor:border}),
  });
}

const storageKey = 'vector-movement-colors-v1';

export function readColorOverrides(saved:unknown):Partial<Colors> {
  const overrides:Partial<Colors> = {};
  if (!saved || typeof saved !== 'object') return overrides;
  for (const key of Object.keys(defaultColors) as (keyof Colors)[]) {
    const value = (saved as Record<string,unknown>)[key];
    if (isHexColor(value)) overrides[key] = value;
  }
  return overrides;
}

export function loadColors(): Colors {
  try {
    return {...defaultColors,...readColorOverrides(JSON.parse(localStorage.getItem(storageKey) ?? 'null'))};
  } catch {
    return {...defaultColors};
  }
}
