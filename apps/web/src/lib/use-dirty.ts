import { useState } from 'react';

/**
 * Whether a form's values differ from those it was mounted with (compared as JSON), for a
 * panel's `dirty` ("Discard changes?"). The form must mount fresh for each opening.
 */
export function useDirty(value: unknown): boolean {
  const [initial] = useState(() => JSON.stringify(value));
  return JSON.stringify(value) !== initial;
}
