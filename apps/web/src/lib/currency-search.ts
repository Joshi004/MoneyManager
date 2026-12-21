/**
 * The currencies a picker lists for a search: codes starting with the query first, then codes
 * containing it; a well-formed 3-letter code not in the list is offered too (any ISO code can
 * be typed, as in the account form).
 */
export function searchCurrencies(all: readonly string[], query: string): string[] {
  const q = query.trim().toUpperCase();
  if (!q) return [...all];
  const starts = all.filter((c) => c.startsWith(q));
  const contains = all.filter((c) => !c.startsWith(q) && c.includes(q));
  const result = [...starts, ...contains];
  if (/^[A-Z]{3}$/.test(q) && !result.includes(q)) result.unshift(q);
  return result;
}

/** Every currency code the browser knows, uppercase and sorted. */
export function allCurrencies(): string[] {
  try {
    return Intl.supportedValuesOf('currency').map((c) => c.toUpperCase());
  } catch {
    return [];
  }
}
