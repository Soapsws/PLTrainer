import test from 'node:test';
import assert from 'node:assert/strict';
import {newRoom} from '../domain/model.ts';
import {referenceLengthForScore} from '../physics/reference.ts';
import {loadRooms} from './repository.ts';

test('legacy stored lengths convert to score without changing body size',()=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const saved=JSON.stringify([{id:'existing',definition:newRoom('Stored room'),local:{config:{startingLength:4,latencyMs:42},lastDeath:{x:12,y:6}}}]);
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>saved}});
  try{
    const rooms=loadRooms();
    assert.equal(rooms[0].id,'existing');
    assert.equal(rooms[0].definition.name,'Stored room');
    assert.equal(referenceLengthForScore(rooms[0].local.config.startingScore),4);
    assert.equal(rooms[0].local.config.latencyMs,42);
    assert.deepEqual(rooms[0].local.lastDeath,{x:12,y:6});
  }finally{if(original)Object.defineProperty(globalThis,'localStorage',original);else delete (globalThis as {localStorage?:Storage}).localStorage}
});
