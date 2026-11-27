import { execute, link, type AsmFile, type RunResult } from './vm';

/** Runs one program per worker; the page terminates the worker to interrupt it (Ctrl+C). */

export interface WorkerRequest {
  files: AsmFile[];
  maxSteps: number;
}

export type WorkerMessage =
  | { type: 'output'; chunk: Uint8Array }
  | { type: 'done'; result: RunResult; elapsedMs: number }
  | { type: 'error'; message: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerMessage, transfer?: Transferable[]): void;
};

scope.onmessage = (event) => {
  const started = performance.now();
  try {
    const result = execute(link(event.data.files), {
      maxSteps: event.data.maxSteps,
      onOutput: (chunk) => scope.postMessage({ type: 'output', chunk }, [chunk.buffer]),
    });
    scope.postMessage({ type: 'done', result, elapsedMs: performance.now() - started });
  } catch (error) {
    scope.postMessage({
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
