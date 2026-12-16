import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleHead } from './head.ts';

test('the visible head is identical when a turn adds a corner before any movement', () => {
  const head = { x: 2, y: 3 };
  const tail = { x: 0, y: 3 };
  assert.deepEqual(sampleHead([head, head, tail], 0.1), sampleHead([head, tail], 0.1));
});

test('the bulb stays at the head and the taper follows both legs of a sharp turn', () => {
  const samples = sampleHead([{ x: 2, y: 3.1 }, { x: 2, y: 3 }, { x: 0, y: 3 }], 0.1);
  assert.deepEqual(samples[0], { x: 2, y: 3.1, radius: 0.095 });
  assert.ok(samples.some(p => p.y > 3 && p.y < 3.1));
  assert.ok(samples.some(p => p.x < 2));
  assert.ok(samples.every(p => p.x === 2 || p.y === 3));
});
