import type { Direction, Point, Rect } from '../domain/model.ts';

export const passiveTargetDecisionInterval = .025;

export function passiveTargetTurn(head:Point,direction:Direction,loop:Rect):Direction|undefined {
  switch (direction) {
    case 'right': return head.x>=loop.x+loop.width ? 'down' : undefined;
    case 'down': return head.y>=loop.y+loop.height ? 'left' : undefined;
    case 'left': return head.x<=loop.x ? 'up' : undefined;
    case 'up': return head.y<=loop.y ? 'right' : undefined;
  }
}
