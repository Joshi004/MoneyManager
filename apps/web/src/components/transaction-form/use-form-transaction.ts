import { useState } from 'react';
import { useTransaction } from '@/data';

/**
 * The transaction an Edit form shows. Once loaded it stays: while a waiting entry is being sent,
 * the device's copy goes a moment before the server's arrives, and an open form with something
 * typed in it must not go with it (Phase 13d).
 */
export function useFormTransaction(id: string | undefined) {
  const query = useTransaction(id);
  const [held, setHeld] = useState(query.data);
  if (query.data && query.data !== held) setHeld(query.data);
  const data = query.data ?? (id !== undefined && held?.id === id ? held : undefined);
  return { query, data };
}
