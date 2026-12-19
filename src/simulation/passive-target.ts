import { vector, type Direction, type Point, type Rect } from '../domain/model.ts';

export const passiveTargetDecisionInterval = .025;
export const passiveTargetLookahead = 1.6;
export type PlannedTurn = {direction:Direction; after:number};

function patrolTurn(head:Point,direction:Direction,loop:Rect):Direction|undefined {
  switch (direction) {
    case 'right': return head.x>=loop.x+loop.width ? 'down' : undefined;
    case 'down': return head.y>=loop.y+loop.height ? 'left' : undefined;
    case 'left': return head.x<=loop.x ? 'up' : undefined;
    case 'up': return head.y<=loop.y ? 'right' : undefined;
  }
}

function perpendicular(direction:Direction):readonly Direction[] {
  return direction==='up' || direction==='down' ? ['left','right'] : ['up','down'];
}

export function passiveTargetTurn(head:Point,direction:Direction,loop:Rect,opponent:Point|undefined,timeSinceTurn:number,
  forecast:(turns:PlannedTurn[])=>number):Direction|undefined {
  const patrol = patrolTurn(head,direction,loop);
  const straight = forecast([]);
  // Give an escape turn time to open space. An imminent collision can still break the commitment.
  if (timeSinceTurn<.35 && straight>=.45) return;
  const distanceFromOpponent = (heading:Direction) => {
    const movement = vector[heading];
    return opponent ? (head.x-opponent.x)*movement.x+(head.y-opponent.y)*movement.y : 0;
  };
  const exits = [...perpendicular(direction)].sort((a,b)=>distanceFromOpponent(b)-distanceFromOpponent(a));
  const choices = new Set([patrol,undefined,...exits]);
  let best = {direction:patrol, survival:-1, direct:-1};
  for (const turn of choices) {
    const inputs:PlannedTurn[] = turn ? [{direction:turn,after:0}] : [];
    const direct = turn ? forecast(inputs) : straight;
    // On the open course there is no need to probe additional exits.
    if (direct>=passiveTargetLookahead-1e-9) return turn;
    let survival = direct;
    for (const after of [.3,.6]) {
      if (after+.025>=direct || survival>=passiveTargetLookahead-1e-9) break;
      for (const exit of perpendicular(turn ?? direction)) {
        survival = Math.max(survival,forecast([...inputs,{direction:exit,after}]));
        if (survival>=passiveTargetLookahead-1e-9) break;
      }
    }
    if (survival>best.survival+1e-9 || (Math.abs(survival-best.survival)<=1e-9 && direct>best.direct+.15)) {
      best = {direction:turn,survival,direct};
    }
  }
  return best.direction;
}
