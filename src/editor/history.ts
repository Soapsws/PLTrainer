import { cloneRoom, roomJSON, type RoomDefinition } from '../domain/model.ts';

type Snapshot = {draft:RoomDefinition; json:string};

export type EditorHistory = {
  present:Snapshot;
  past:Snapshot[];
  gesture?:symbol;
};

export function startHistory(definition:RoomDefinition):EditorHistory {
  const draft = cloneRoom(definition);
  return {present:{draft,json:roomJSON(draft)},past:[]};
}

export function recordDraft(history:EditorHistory,draft:RoomDefinition,gesture?:symbol):EditorHistory {
  const json = roomJSON(draft);
  if (json===history.present.json) return history;

  if (gesture && history.gesture===gesture && history.past.length) {
    const beforeGesture = history.past.at(-1)!;
    if (json===beforeGesture.json) return undoDraft(history);
    return {...history,present:{draft,json}};
  }

  return {present:{draft,json},past:[...history.past.slice(-99),history.present],gesture};
}

export function undoDraft(history:EditorHistory):EditorHistory {
  const previous = history.past.at(-1);
  return previous ? {present:previous,past:history.past.slice(0,-1)} : history;
}
