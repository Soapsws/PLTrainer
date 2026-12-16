import type { Point } from '../domain/model.ts';

type HeadSample = Point & { radius: number };

/** Center the bulb on the head and taper along the body by distance traveled. */
export function sampleHead(body: readonly Point[], width: number): HeadSample[] {
  const samples: HeadSample[] = [{ ...body[0], radius: width * 0.95 }];
  let segment = 0;
  let segmentStart = 0;
  let segmentLength = 0;

  const taperLength = width * 2;
  const intervals = 16;
  for (let i = 1; i < intervals; i++) {
    const fraction = i / intervals;
    const distance = fraction * taperLength;
    while (segment < body.length - 1 && distance > segmentStart + segmentLength) {
      segmentStart += segmentLength;
      const from = body[segment];
      const to = body[++segment];
      segmentLength = Math.hypot(to.x - from.x, to.y - from.y);
    }
    if (distance > segmentStart + segmentLength) break;

    const from = body[segment - 1];
    const to = body[segment];
    const along = (distance - segmentStart) / segmentLength;
    const radius = width * (0.5 + 0.45 * (1 - fraction * fraction) ** 2);
    samples.push({
      x: from.x + (to.x - from.x) * along,
      y: from.y + (to.y - from.y) * along,
      radius,
    });
  }
  return samples;
}
