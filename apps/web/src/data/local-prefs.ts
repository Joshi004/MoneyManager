/**
 * Small device-local preferences (not server data): the last-used account for quick add.
 */
const LAST_ACCOUNT = 'mm.lastAccountId';

export function getLastAccountId(): string | null {
  try {
    return localStorage.getItem(LAST_ACCOUNT);
  } catch {
    return null;
  }
}

export function setLastAccountId(id: string): void {
  try {
    localStorage.setItem(LAST_ACCOUNT, id);
  } catch {
    // Storage may be unavailable (private mode); the default is just less smart.
  }
}
