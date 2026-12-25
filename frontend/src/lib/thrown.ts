/**
 * What a thrown value says about itself, or null when it says nothing. A `DOMException` of another
 * realm is not an `Error` instance here, so the message is looked for on any object.
 */
export function messageOfThrown(thrown: unknown): string | null {
  if (typeof thrown !== 'object' || thrown === null || !('message' in thrown)) return null;
  const { message } = thrown;
  return typeof message === 'string' && message !== '' ? message : null;
}
