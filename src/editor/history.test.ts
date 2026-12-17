import test from 'node:test';
import assert from 'node:assert/strict';
import { cloneRoom, newRoom, switchRoomMode } from '../domain/model.ts';
import { recordDraft, startHistory, undoDraft } from './history.ts';

test('one undo restores the entire drag, and a second undo restores the preceding edit', () => {
  const initial = startHistory(newRoom());
  const renamed = recordDraft(initial,{...initial.present.draft,name:'Practice'});
  const gesture = Symbol();
  const firstMove = recordDraft(renamed,{...renamed.present.draft,spawn:{x:7,y:14,direction:'right'}},gesture);
  const lastMove = recordDraft(firstMove,{...firstMove.present.draft,spawn:{x:9,y:14,direction:'right'}},gesture);
  assert.deepEqual(undoDraft(lastMove).present,renamed.present);
  assert.deepEqual(undoDraft(undoDraft(lastMove)),initial);
});

test('no-op edits and drags that return to their starting position add no undo entry', () => {
  const initial = startHistory(newRoom());
  const sameDraft = cloneRoom(initial.present.draft);
  assert.equal(recordDraft(initial,sameDraft),initial);
  const gesture = Symbol();
  const moved = recordDraft(initial,{...sameDraft,spawn:{x:7,y:14,direction:'right'}},gesture);
  assert.deepEqual(recordDraft(moved,sameDraft,gesture),initial);
});

test('undo restores mode-specific data removed by a mode change', () => {
  const room = newRoom();
  switchRoomMode(room,'navigation');
  const initial = startHistory(room);
  const changed = cloneRoom(room);
  switchRoomMode(changed,'survival');
  assert.ok(changed.hotspots?.length);
  assert.deepEqual(undoDraft(recordDraft(initial,changed)).present.draft,room);
});
