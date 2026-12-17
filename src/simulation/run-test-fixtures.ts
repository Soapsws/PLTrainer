import { createRun, createTraceRecording } from './engine.ts';

const zeroJitter = () => 0;

export const createRunWithoutJitter:typeof createRun = (room,profile,sample=zeroJitter) =>
  createRun(room,profile,sample);

export const createTraceRecordingWithoutJitter:typeof createTraceRecording = (room,sample=zeroJitter) =>
  createTraceRecording(room,sample);
