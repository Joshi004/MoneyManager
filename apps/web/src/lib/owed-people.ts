/** The people to pick from when somebody owes or is lent to (SPEC §6.2 *Owed*, Phase 15). */
import { isOpen, nameKey, type OwedBalance } from './owed-form';

export interface Person {
  name: string;
  balances: { id: string; currency: string; balance: number }[];
}

/**
 * Everyone with an open Owed balance, once each: the largest amounts first, then by name.
 * `exceptId` is the balance the payment is made from, which can't owe itself.
 */
export function owedPeople(accounts: readonly OwedBalance[], exceptId?: string): Person[] {
  const people = new Map<string, Person & { size: number }>();
  for (const a of accounts) {
    if (!isOpen(a) || a.id === exceptId) continue;
    const person = people.get(nameKey(a.name)) ?? { name: a.name.trim(), balances: [], size: 0 };
    person.balances.push({ id: a.id, currency: a.currency, balance: a.balance });
    person.size += Math.abs(a.baseBalance ?? 0);
    people.set(nameKey(a.name), person);
  }
  return [...people.values()]
    .sort((a, b) => b.size - a.size || a.name.localeCompare(b.name))
    .map(({ name, balances }) => ({ name, balances }));
}

/** The names that contain the text, and the text itself when nobody has exactly that name. */
export function searchPeople<P extends { name: string }>(
  people: readonly P[],
  query: string,
): { found: P[]; newName: string | null } {
  const q = nameKey(query);
  return {
    found: people.filter((p) => nameKey(p.name).includes(q)),
    newName: q && !people.some((p) => nameKey(p.name) === q) ? query.trim() : null,
  };
}
