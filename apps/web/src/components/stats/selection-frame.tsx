import { ChevronRightIcon, XIcon } from 'lucide-react';
import { useEffect, useId, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import type { Crumb } from '@/lib/stats-url';

/**
 * The drill path ("Stats › Aug 2026 › Food"): the earlier steps are buttons that step back to
 * them (the first closes), the last is the page shown.
 */
export function Breadcrumbs({
  crumbs,
  onStep,
}: {
  crumbs: readonly Crumb[];
  onStep: (crumb: Crumb) => void;
}) {
  return (
    <nav aria-label="Drill path" className="min-w-0">
      <ol className="flex flex-wrap items-center gap-x-0.5 text-subhead text-muted-foreground">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li key={`${c.level}-${c.depth}`} className="flex min-w-0 items-center gap-0.5">
              {i > 0 ? <ChevronRightIcon aria-hidden className="size-3.5 shrink-0" /> : null}
              {last ? (
                <span aria-current="page" className="truncate font-medium text-foreground">
                  {c.label}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onStep(c)}
                  className="inline-flex h-11 max-w-40 cursor-pointer items-center truncate rounded px-1 text-primary outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-fine:h-7"
                >
                  {c.label}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * Where a selection opens (UX_PLAN U13.5, decision 12): a sheet on the phone, a centred dialog on
 * tablets, and on the Mac a pane in the page beside the cards, not over them, so the charts stay
 * clickable while it's open. The URL is its history entry (`history={false}`). Both carry the
 * deepest step's name as their title, and the breadcrumbs once the path is two steps deep (one
 * step's crumb would only repeat the title).
 */
export function SelectionFrame({
  inline,
  open,
  title,
  description,
  crumbs,
  onStep,
  onClose,
  children,
}: {
  /** The Mac's in-page pane rather than a sheet or dialog. */
  inline: boolean;
  open: boolean;
  title: string;
  description?: string | undefined;
  crumbs: readonly Crumb[];
  onStep: (crumb: Crumb) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  if (inline) {
    return open ? (
      <SelectionPane
        title={title}
        description={description}
        crumbs={crumbs}
        onStep={onStep}
        onClose={onClose}
      >
        {children}
      </SelectionPane>
    ) : null;
  }
  return (
    <ResponsivePanel
      open={open}
      onOpenChange={(next) => !next && onClose()}
      history={false}
      detents="medium-large"
    >
      <PanelContent>
        <div data-testid="stats-selection" className="flex flex-col gap-3">
          {crumbs.length > 2 ? <Breadcrumbs crumbs={crumbs} onStep={onStep} /> : null}
          <PanelHeader>
            <PanelTitle>{title}</PanelTitle>
            {description ? <PanelDescription>{description}</PanelDescription> : null}
          </PanelHeader>
          {children}
        </div>
      </PanelContent>
    </ResponsivePanel>
  );
}

function SelectionPane({
  title,
  description,
  crumbs,
  onStep,
  onClose,
  children,
}: {
  title: string;
  description?: string | undefined;
  crumbs: readonly Crumb[];
  onStep: (crumb: Crumb) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const id = useId();
  // Esc closes the pane, unless it's meant for something else (a field, an open menu or panel).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [role="dialog"], [role="menu"]')) return;
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <section
      aria-labelledby={id}
      data-testid="stats-selection"
      data-panel="inline"
      className="sticky top-4 flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col overflow-hidden rounded-2xl border bg-card"
    >
      <div className="flex items-start gap-2 border-b px-4 py-3">
        <div className="flex min-w-0 flex-1 flex-col">
          {crumbs.length > 2 ? <Breadcrumbs crumbs={crumbs} onStep={onStep} /> : null}
          <h2 id={id} className="text-headline font-semibold">
            {title}
          </h2>
          {description ? (
            <p className="text-footnote text-muted-foreground">{description}</p>
          ) : null}
        </div>
        <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose} className="-mr-2">
          <XIcon />
        </Button>
      </div>
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-4">{children}</div>
    </section>
  );
}
