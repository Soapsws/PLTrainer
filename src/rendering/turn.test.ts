import test from 'node:test';
import assert from 'node:assert/strict';
import { HeadTurnPresentation, provisionalHeadTurnSeconds } from './turn.ts';

test('visual heading begins at the prior angle and settles on the new direction', () => {
  const p = new HeadTurnPresentation();
  assert.equal(p.angle('right', 0), 0);
  assert.equal(p.angle('down', 1), 0);
  const halfway = p.angle('down', 1 + provisionalHeadTurnSeconds / 2);
  assert.ok(halfway > 0 && halfway < Math.PI / 2);
  assert.ok(Math.abs(p.angle('down', 1 + provisionalHeadTurnSeconds) - Math.PI / 2) < 1e-12);
});

test('rapid sequential turns begin from the current visual heading without a jump', () => {
  const p = new HeadTurnPresentation();
  p.angle('right', 0);
  p.angle('down', 1);
  const before = p.angle('down', 1.03);
  assert.ok(Math.abs(p.angle('left', 1.03) - before) < 1e-12);
  assert.ok(Math.abs(p.angle('left', 1.2) - Math.PI) < 1e-12);
});

test('turn across the angle boundary follows the short quarter turn', () => {
  const p = new HeadTurnPresentation();
  p.angle('left', 0);
  assert.equal(p.angle('up', 1), Math.PI);
  const halfway = p.angle('up', 1 + provisionalHeadTurnSeconds / 2);
  assert.ok(halfway > Math.PI && halfway < Math.PI * 1.5);
});
