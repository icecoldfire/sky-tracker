/** Whether `e` is what an aborted `fetch` (or any other abortable operation) rejects with. */
export function isAbortError(e: unknown): boolean {
  return e instanceof DOMException && e.name === 'AbortError';
}
