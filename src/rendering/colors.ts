export const defaultColors = {
  body: '#65f4d5',
  tracer: '#ff3030',
  tracerHead: '#ffca00',
  wall: '#07343d',
  wallBorder: '#b3f9ff',
};

export type Colors = typeof defaultColors;

const storageKey = 'vector-movement-colors-v1';

export function loadColors(): Colors {
  const colors = {...defaultColors};
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    for (const key of Object.keys(colors) as (keyof Colors)[]) {
      const value = saved?.[key];
      if (typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)) colors[key] = value;
    }
  } catch {
    // The defaults remain usable if storage is unavailable.
  }
  return colors;
}

export function saveColors(colors: Colors) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(colors));
  } catch {
    // Colors can still be changed for the current session.
  }
}
