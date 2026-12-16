import { createRun, createTraceRecording } from './engine.ts';

const zeroJitter = () => 0;

export const createRunWithoutJitter:typeof createRun = (room,config,profile,sample=zeroJitter) =>
  createRun(room,config,profile,sample);

export const createTraceRecordingWithoutJitter:typeof createTraceRecording = (room,config,sample=zeroJitter) =>
  createTraceRecording(room,config,sample);
