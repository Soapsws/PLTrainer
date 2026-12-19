import test from 'node:test';import assert from 'node:assert/strict';import {cloneRoom,defaultNavigationGoal,gameModes,modeFor,newRoom,readSavedRoomDefinition,roomJSON,switchRoomMode,validateRoom} from './model.ts';
test('room JSON strips unrelated fields and preserves fractional geometry',()=>{const source:any=newRoom();source.obstacles[0].x=14.125;source.runConfig={startingLength:99};source.obstacles[0].script='bad';const result=validateRoom(source);assert.equal(result.obstacles[0].x,14.125);assert.equal((result as any).runConfig,undefined);assert.equal((result.obstacles[0] as any).script,undefined);assert.deepEqual(validateRoom(JSON.parse(roomJSON(result))),result)});
test('invalid import rejects without changing source',()=>{const source=newRoom(),before=JSON.stringify(source);source.obstacles[0].id=source.obstacles[1].id;assert.throws(()=>validateRoom(source),/unique/);assert.notEqual(JSON.stringify(source),before)});

test('optional map descriptions preserve paragraphs in JSON',()=>{
  const map = validateRoom({...newRoom(),description:'  Practice wall turns.\n\nTry the narrow exit.  '});
  assert.equal(map.description,'Practice wall turns.\n\nTry the narrow exit.');
  assert.deepEqual(readSavedRoomDefinition(JSON.parse(roomJSON(map))),map);
  assert.equal(validateRoom({...map,description:' \n '}).description,undefined);
  assert.throws(()=>validateRoom({...map,description:8}),/Map description must be text/);
});

test('walls and snake segments accept only cardinal rotations in new map definitions',()=>{
  const room = newRoom();
  room.obstacles = [{...room.obstacles[0],rotation:18}];
  assert.throws(()=>validateRoom(room),/cardinal rotation/);
  room.obstacles[0] = {...room.obstacles[0],kind:'snake-segment',height:.1,rotation:35};
  assert.throws(()=>validateRoom(room),/cardinal rotation/);
  for (const degrees of [0,90,180,270,-90,450]) {
    room.obstacles[0].rotation = degrees;
    assert.equal(validateRoom(room).obstacles[0].rotation ?? 0,((degrees%360)+360)%360);
  }
});

test('saved maps snap a legacy angle when the fit stays legal and preserve a map that needs manual repair',()=>{
  const room = newRoom();
  room.obstacles = [
    {id:'clear',x:14,y:4,width:3,height:1,boostable:false,rotation:18},
    {id:'near-spawn',x:4,y:13.8,width:4,height:.4,boostable:false,rotation:40},
  ];
  const saved = readSavedRoomDefinition(room);
  assert.equal(saved.obstacles[0].rotation,undefined);
  assert.equal(saved.obstacles[1].rotation,40);
  assert.equal(room.obstacles[0].rotation,18);
});

test('legacy maps default to zero countdown and fractional seconds survive JSON and mode changes',()=>{
  const room = newRoom();
  delete room.countdown;
  assert.equal(validateRoom(room).countdown,0);
  room.countdown = 2.75;
  switchRoomMode(room,'survival');
  assert.equal(validateRoom(JSON.parse(roomJSON(room))).countdown,2.75);
  for (const invalid of [-1,Infinity,NaN,'3',null]) {
    assert.throws(()=>validateRoom({...room,countdown:invalid}),/Countdown/);
  }
});

test('each gamemode transition removes its dedicated geometry and preserves shared map data',()=>{
  const shared = {...newRoom(),startingScore:3200,latencyMs:35,speedMultiplier:1.25,food:[{x:8,y:14}]};
  const goal = {x:33,y:11,width:2,height:3};
  const trace = [{x:8,y:8},{x:8,y:11}];
  const hotspots = [{id:'test',x:8,y:9,radius:1,start:0,warning:1,active:1}];
  for (const from of gameModes) {
    const original = validateRoom({...shared,mode:from,goal,trace,traceDifficulty:'hard',hotspots});
    assert.equal(original.goal !== null,from==='navigation' || from==='tracer');
    assert.equal('trace' in original,from==='tracer');
    assert.equal(original.traceDifficulty,from==='tracer' ? 'hard' : undefined);
    assert.equal('hotspots' in original,from==='survival');
    for (const to of gameModes) {
      if (from===to) continue;
      const draft = cloneRoom(original);
      switchRoomMode(draft,to);
      assert.equal(modeFor(draft),to);
      assert.deepEqual(draft.goal,to==='navigation' ? defaultNavigationGoal(shared.arena) : null);
      assert.equal('trace' in draft,false);
      assert.equal('traceDifficulty' in draft,false);
      assert.equal(draft.hotspots?.length,to==='survival' ? 3 : undefined);
      assert.ok(draft.hotspots?.every(spot=>spot.id!=='test') ?? true);
      if (to!=='tracer') assert.equal(modeFor(validateRoom(draft)),to);
      const {mode,hotspots:preplaced,goal:replacementGoal,...remaining} = draft;
      const {goal:sharedGoal,...sharedFields} = shared;
      assert.deepEqual(remaining,sharedFields);
      switchRoomMode(draft,from);
      assert.deepEqual(draft.goal,from==='navigation' ? defaultNavigationGoal(shared.arena) : null);
      assert.equal('trace' in draft,false);
      assert.equal(draft.hotspots?.length,from==='survival' ? 3 : undefined);
    }
  }
});

test('Tracer difficulty defaults to Medium and round-trips through map JSON',()=>{
  const legacy = {...newRoom(),mode:'tracer',trace:[{x:8,y:8},{x:8,y:11}]};
  assert.equal(validateRoom(legacy).traceDifficulty,'medium');
  const pro = validateRoom({...legacy,traceDifficulty:'pro'});
  assert.equal(validateRoom(JSON.parse(roomJSON(pro))).traceDifficulty,'pro');
  assert.throws(()=>validateRoom({...legacy,traceDifficulty:'expert'}),/Unknown Tracer difficulty/);
});


test('map speed multiplier defaults to one and round-trips through map JSON', () => {
  assert.equal(validateRoom(newRoom()).speedMultiplier,1);
  const map = validateRoom({...newRoom(),speedMultiplier:.75});
  assert.equal(validateRoom(JSON.parse(roomJSON(map))).speedMultiplier,.75);
  for (const speedMultiplier of [0,-1,Infinity,NaN,'2',null]) {
    assert.throws(()=>validateRoom({...newRoom(),speedMultiplier}),/Speed multiplier/);
  }
});


test('legacy hotspot timers stay fixed and ranged timers round-trip through JSON', () => {
  const fixed = {id:'fixed',x:8,y:8,radius:1,start:3,warning:1,active:.5,repeat:7};
  const varied = {...fixed,id:'varied',start:{min:2,max:6.5},warning:{min:.85,max:1.35},
    active:{min:.35,max:.65},repeat:{min:4.8,max:7.2}};
  const map = validateRoom({...newRoom(),mode:'survival',hotspots:[fixed,varied]});
  assert.deepEqual(map.hotspots,[fixed,varied]);
  assert.deepEqual(validateRoom(JSON.parse(roomJSON(map))),map);
  assert.throws(()=>validateRoom({...map,hotspots:[{...varied,start:{min:5,max:2}}]}),/maximum must be at least its minimum/);
  assert.throws(()=>validateRoom({...map,hotspots:[{...varied,repeat:{min:-1,max:5}}]}),/respawn delay bounds must be at least 0/);
});

test('zero and short decimal hotspot respawn delays survive JSON',()=>{
  const spot = {id:'fractional',x:8,y:8,radius:.125,start:.15,warning:.6,active:1,repeat:{min:0,max:.6}};
  const map = validateRoom({...newRoom(),mode:'survival',hotspots:[spot]});
  assert.deepEqual(validateRoom(JSON.parse(roomJSON(map))).hotspots,[spot]);
});
