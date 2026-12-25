import type { EnginePort } from './engineClient';
import type { EngineAnswer } from './engine';

/** Starts the engine's worker (`engine.worker.ts`) and returns the connection to it. */
export function openEngineWorker(): EnginePort {
  const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module', name: 'sky-engine' });
  return {
    post: (task) => {
      worker.postMessage(task);
    },
    listen: (onAnswer, onFailure) => {
      worker.onmessage = (event: MessageEvent<EngineAnswer>) => {
        onAnswer(event.data);
      };
      worker.onerror = (event) => {
        // A worker whose script failed to load reports a plain event, without a message.
        onFailure(event instanceof ErrorEvent && event.message !== '' ? event.message : null);
      };
      worker.onmessageerror = () => {
        // An answer that cannot be read: the browser gives no account of it.
        onFailure(null);
      };
    },
    close: () => {
      worker.terminate();
    },
  };
}
