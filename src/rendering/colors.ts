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

const storageKey = 'vector-movement-colors-v1';

export function readColorOverrides(saved:unknown):Partial<Colors> {
  const overrides:Partial<Colors> = {};
  if (!saved || typeof saved !== 'object') return overrides;
  for (const key of Object.keys(defaultColors) as (keyof Colors)[]) {
    const value = (saved as Record<string,unknown>)[key];
    if (typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)) overrides[key] = value;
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
