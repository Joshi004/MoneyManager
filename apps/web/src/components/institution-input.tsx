import { Autocomplete } from '@base-ui/react/autocomplete';
import { searchInstitutions, type Institution } from '@mm/core';
import { useMemo } from 'react';
import { InstitutionLogo } from '@/components/institution-logo';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/**
 * The account form's Institution (SPEC §6.1; UX_PLAN.md U3.6): a text field that suggests the
 * registry's institutions with their logos as you type. Picking one writes its name; any other
 * text is kept as typed ("Other…"), so the value stays free text. The tile at the start shows the
 * logo or monogram the account will get.
 */
export function InstitutionInput({
  id,
  value,
  onChange,
  placeholder,
  maxLength,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
}) {
  const items = useMemo(() => searchInstitutions(value), [value]);
  return (
    <Autocomplete.Root
      items={items}
      filteredItems={items}
      value={value}
      onValueChange={(next) => onChange(next)}
      itemToStringValue={(i: Institution) => i.name}
      openOnInputClick
      limit={8}
    >
      <div className="relative">
        {value.trim() ? (
          <InstitutionLogo
            institution={value}
            size={32}
            className="pointer-events-none absolute top-1.5 left-1.5"
          />
        ) : null}
        <Autocomplete.Input
          id={id}
          render={<Input />}
          placeholder={placeholder}
          maxLength={maxLength}
          autoComplete="off"
          className={cn(value.trim() && 'pl-11')}
        />
      </div>
      <Autocomplete.Portal>
        <Autocomplete.Positioner className="z-[70] outline-none" sideOffset={4}>
          <Autocomplete.Popup className="w-[max(var(--anchor-width),16rem)] max-w-[var(--available-width)] overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-popover">
            <Autocomplete.List className="max-h-[min(20rem,var(--available-height))] overflow-y-auto overscroll-contain py-1 data-empty:p-0">
              {(i: Institution) => (
                <Autocomplete.Item
                  key={i.key}
                  value={i}
                  className="flex min-h-11 cursor-default items-center gap-3 px-3 py-1.5 text-base outline-none select-none data-highlighted:bg-accent pointer-fine:min-h-9 pointer-fine:text-sm"
                >
                  <InstitutionLogo institution={i.name} size={32} />
                  <span className="truncate">{i.name}</span>
                </Autocomplete.Item>
              )}
            </Autocomplete.List>
          </Autocomplete.Popup>
        </Autocomplete.Positioner>
      </Autocomplete.Portal>
    </Autocomplete.Root>
  );
}
