// The worker side of `createWorkerEngine`: answers each task with the outcome of its job.

import { runJob } from './runJob';
import type { EngineTask, EngineAnswer } from './engine';

addEventListener('message', (event: MessageEvent<EngineTask>) => {
  const { id, job } = event.data;
  const answer: EngineAnswer = { id, outcome: runJob(job) };
  postMessage(answer);
});
