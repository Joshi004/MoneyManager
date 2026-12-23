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
 * The drill path above a selection's title ("Stats › Aug 2026" over "Food"): the steps that
 * lead to the one shown, each a button that steps back to it (the first closes). The step shown
 * is the title under it, so it isn't repeated here.
 */
export function Breadcrumbs({
  crumbs,
  onStep,
}: {
  /** The whole path, the step shown last (it is left out). */
  crumbs: readonly Crumb[];
  onStep: (crumb: Crumb) => void;
}) {
  return (
    <nav aria-label="Drill path" className="-mb-1 min-w-0">
      <ol className="flex flex-wrap items-center gap-x-0.5 text-subhead text-muted-foreground">
        {crumbs.slice(0, -1).map((c, i) => (
          <li key={`${c.level}-${c.depth}`} className="flex min-w-0 items-center gap-0.5">
            {i > 0 ? <ChevronRightIcon aria-hidden className="size-3.5 shrink-0" /> : null}
            <button
              type="button"
              onClick={() => onStep(c)}
              className="inline-flex h-11 max-w-40 cursor-pointer items-center truncate rounded px-1 text-primary outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:min-w-11 pointer-coarse:justify-center pointer-fine:h-7"
            >
              {c.label}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * Where a selection opens (UX_PLAN U13.5, decision 12): a sheet on the phone, a centred dialog on
 * tablets, and on the Mac a pane in the page beside the cards, not over them, so the charts stay
 * clickable while it's open. The URL is its history entry (`history={false}`). Both carry the
 * deepest step's name as their title, and above it the steps that lead there once the path is
 * two steps deep (at one step the trail would be "Stats" alone).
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
