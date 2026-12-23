import { PARSERS } from '@mm/parsers/statements';
import { FileSpreadsheetIcon, TriangleAlertIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { InstitutionLogo } from '@/components/institution-logo';
import { SyncFirst } from '@/components/sync-first';
import { Button } from '@/components/ui/button';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import { useAccounts, useStatementImports } from '@/data';
import { dayLabel } from '@/lib/dates';
import { useLayout } from '@/lib/layout';
import { periodText } from '@/lib/statements';
import { useSyncFirst } from '@/lib/sync-first';
import { cn } from '@/lib/utils';
import { todayLocal } from '@mm/core';

/** How many of the last imports the page lists. */
const RECENT = 5;
const SUPPORTED = new Intl.ListFormat('en-GB').format(PARSERS.map((p) => p.label));

/**
 * Pick a statement (SPEC §6.8): one button, and a drop zone on the Mac. A refused file says why
 * and what to do next, right here. Below: the last imports, for information.
 */
export function PickStep({
  reading,
  refusal,
  hint,
  onFile,
}: {
  reading: boolean;
  refusal: { message: string; next: string | null } | null;
  /** What it is for, when a month's close opened the page. */
  hint: string | null;
  onFile: (file: File) => void;
}) {
  const block = useSyncFirst();
  const desktop = useLayout().layout === 'desktop';
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const blocked = reading || block !== null;

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 pb-6">
      <div
        data-testid="statement-drop"
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={(e) => {
          // Also while it can't be read: the browser would open the file in place of the app.
          e.preventDefault();
          setOver(false);
          const file = e.dataTransfer.files[0];
          if (file && !blocked) onFile(file);
        }}
        className={cn(
          'flex flex-col items-center gap-4 rounded-2xl bg-card px-6 py-8 text-center pointer-fine:border pointer-fine:border-dashed',
          over && 'ring-2 ring-primary',
        )}
      >
        <span className="flex size-14 items-center justify-center rounded-2xl bg-primary/12 text-primary">
          <FileSpreadsheetIcon aria-hidden className="size-7" />
        </span>
        <div className="space-y-1">
          <p className="text-headline font-semibold">
            {reading ? 'Reading the statement…' : 'Add what a statement has and the app doesn’t'}
          </p>
          <p className="text-subhead text-muted-foreground">
            Any period, whenever you like. The file is read on this device; it isn’t uploaded or
            kept.
          </p>
          {hint ? (
            <p className="text-subhead" data-testid="statement-hint">
              {hint}
            </p>
          ) : null}
        </div>
        {refusal ? (
          <div
            role="alert"
            data-testid="statement-refusal"
            className="flex w-full gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-left text-subhead"
          >
            <TriangleAlertIcon aria-hidden className="mt-0.5 size-5 shrink-0 text-destructive" />
            <div className="space-y-1">
              <p className="font-medium">{refusal.message}</p>
              {refusal.next ? <p className="text-muted-foreground">{refusal.next}</p> : null}
            </div>
          </div>
        ) : null}
        <input
          ref={input}
          type="file"
          hidden
          data-testid="statement-file"
          accept=".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(e) => {
            const file = e.target.files?.[0];
            // The same file can be chosen again.
            e.target.value = '';
            if (file) onFile(file);
          }}
        />
        <Button
          size="lg"
          className="w-full max-w-xs"
          disabled={blocked}
          onClick={() => input.current?.click()}
        >
          {refusal ? 'Choose another file' : 'Choose a statement'}
        </Button>
        <SyncFirst block={block} needs="Comparing a statement with the app" />
        <p className="text-footnote text-muted-foreground">
          {desktop && !block ? 'Or drop it here. ' : ''}Excel files from {SUPPORTED}.
        </p>
      </div>
      <RecentImports />
    </div>
  );
}

/** Nothing while it loads, fails or is empty: the page works without it. */
function RecentImports() {
  const imports = useStatementImports().data ?? [];
  const accounts = useAccounts().data ?? [];
  if (imports.length === 0) return null;
  return (
    <GroupedList title="Last imports">
      {imports.slice(0, RECENT).map((i) => {
        const account = accounts.find((a) => a.id === i.accountId);
        return (
          <Row
            key={i.id}
            icon={account ? <InstitutionLogo account={account} size={32} /> : undefined}
            title={account?.name ?? 'Account'}
            detail={`${periodText(i.from, i.to)} · ${i.added} added, ${i.matched} matched`}
            value={
              <span className="text-subhead text-muted-foreground">
                {dayLabel(todayLocal(new Date(i.createdAt)))}
              </span>
            }
          />
        );
      })}
    </GroupedList>
  );
}
