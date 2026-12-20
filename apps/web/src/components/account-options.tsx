import type { Account } from '@mm/core';
import { groupAccounts } from '@/lib/accounts';
import { ACCOUNT_GROUP_LABEL } from '@/lib/labels';

/**
 * `<option>`s for an account picker, in an `<optgroup>` per type (SPEC §6.1, v0.24). Goes inside
 * a NativeSelect, after any "Choose" or "All accounts" option.
 */
export function AccountOptions<A extends Account>({
  accounts,
  label,
}: {
  accounts: readonly A[];
  label: (account: A) => string;
}) {
  return groupAccounts(accounts).map((g) => (
    <optgroup key={g.type} label={ACCOUNT_GROUP_LABEL[g.type]}>
      {g.accounts.map((a) => (
        <option key={a.id} value={a.id}>
          {label(a)}
        </option>
      ))}
    </optgroup>
  ));
}
