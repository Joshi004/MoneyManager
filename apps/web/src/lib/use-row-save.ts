import { useRef, useState } from 'react';

/**
 * One row of the month-close checklist saving on its own (UX_PLAN U14 decision 4): Enter, or
 * leaving the field, or a button. A save of the value already on its way or just saved is
 * skipped (Enter, then the blur that follows it); the error of the last attempt is kept for the
 * row.
 */
export function useRowSave<T>(save: (value: T) => Promise<unknown>) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const last = useRef<{ value: T } | null>(null);

  /** True once saved; false when skipped or failed. */
  async function run(value: T): Promise<boolean> {
    if (last.current && Object.is(last.current.value, value)) return false;
    last.current = { value };
    setSaving(true);
    setError('');
    try {
      await save(value);
      return true;
    } catch (err) {
      last.current = null;
      setError(err instanceof Error ? err.message : 'Could not save');
      return false;
    } finally {
      setSaving(false);
    }
  }

  return { saving, error, setError, run };
}
