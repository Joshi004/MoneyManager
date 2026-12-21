import { CheckIcon, SearchIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import { Input } from '@/components/ui/input';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import { getRecentCurrencies, pushRecentCurrency } from '@/data';
import { allCurrencies, searchCurrencies } from '@/lib/currency-search';
import { COMMON_CURRENCIES } from '@/lib/labels';

const SEARCH_LIMIT = 40;

function currencyName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'currency' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/**
 * Pick a currency (UX_PLAN U3.3): the account's currency, recent picks, the common list, and
 * search by code. A sheet with medium and large detents on phones; a dialog elsewhere.
 */
export function CurrencySheet({
  open,
  onOpenChange,
  value,
  accountCurrency,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: string;
  accountCurrency?: string;
  onSelect: (code: string) => void;
}) {
  const [query, setQuery] = useState('');
  const all = useMemo(() => allCurrencies(), []);
  // Read when the sheet opens; picking updates it for next time.
  const recent = useMemo(() => (open ? getRecentCurrencies() : []), [open]);

  function pick(code: string) {
    pushRecentCurrency(code);
    onSelect(code);
    setQuery('');
    onOpenChange(false);
  }

  const item = (code: string) => (
    <Row
      key={code}
      title={code}
      detail={currencyName(code)}
      chevron={false}
      onClick={() => pick(code)}
      value={
        code === value ? <CheckIcon aria-label="Selected" className="size-5 text-primary" /> : null
      }
    />
  );

  const common = COMMON_CURRENCIES.filter((c) => c !== accountCurrency && !recent.includes(c));
  const results = query.trim() ? searchCurrencies(all, query).slice(0, SEARCH_LIMIT) : [];

  return (
    <ResponsivePanel
      open={open}
      onOpenChange={(o) => {
        if (!o) setQuery('');
        onOpenChange(o);
      }}
      detents="medium-large"
    >
      <PanelContent>
        <PanelHeader>
          <PanelTitle>Currency</PanelTitle>
          <PanelDescription className="sr-only">Pick the currency of this amount.</PanelDescription>
        </PanelHeader>
        <div className="relative">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Search by code"
            placeholder="Search by code, e.g. JPY"
            autoCapitalize="characters"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        {query.trim() ? (
          results.length ? (
            <GroupedList title="Results">{results.map(item)}</GroupedList>
          ) : (
            <p className="px-1 text-sm text-muted-foreground">No currency matches.</p>
          )
        ) : (
          <>
            {accountCurrency ? (
              <GroupedList title="Account">{item(accountCurrency)}</GroupedList>
            ) : null}
            {recent.filter((c) => c !== accountCurrency).length ? (
              <GroupedList title="Recent">
                {recent.filter((c) => c !== accountCurrency).map(item)}
              </GroupedList>
            ) : null}
            {common.length ? <GroupedList title="Common">{common.map(item)}</GroupedList> : null}
          </>
        )}
      </PanelContent>
    </ResponsivePanel>
  );
}
