/**
 * Stable ids for imported rows (SPEC v0.9): the same source row gets the same id on every run, so
 * a re-run updates rows in place. The id is a valid UUIDv7 (R15): its timestamp is the row's date
 * (UTC midnight), the rest comes from a hash of the row's natural key. The hash is passed in
 * (`node:crypto` in the import script), so this stays pure and synchronous.
 */
export type HashFn = (key: string) => Uint8Array;

export function stableUuidV7(key: string, date: string, hash: HashFn): string {
  const ms = Date.UTC(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8, 10)) || 1,
  );
  if (!Number.isFinite(ms) || ms < 0) throw new RangeError(`Not a date: ${date}`);
  const h = hash(key);
  if (h.length < 10) throw new RangeError('The hash must have at least 10 bytes');
  const bytes = new Uint8Array(16);
  let t = BigInt(ms);
  for (let i = 5; i >= 0; i--) {
    bytes[i] = Number(t & 0xffn);
    t >>= 8n;
  }
  bytes.set(h.subarray(0, 10), 6);
  bytes[6] = 0x70 | (bytes[6]! & 0x0f); // version 7
  bytes[8] = 0x80 | (bytes[8]! & 0x3f); // RFC 9562 variant
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
