import { v7 } from 'uuid';

/** A new UUIDv7 (time-ordered; may be generated on the device, R15). */
export function newId(): string {
  return v7();
}
