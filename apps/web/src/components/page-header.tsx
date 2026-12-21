import { ChevronLeftIcon } from 'lucide-react';
import type * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { SyncBanner } from '@/components/app-status';
import { Button } from '@/components/ui/button';
import { useLayout } from '@/lib/layout';
import { cn } from '@/lib/utils';

type HeaderProps = {
  title: string;
  /** Show a back button (goes back in history, or to `back` if there is none). */
  back?: string;
  /** At most two, trailing. */
  actions?: React.ReactNode;
};

function BackButton({ to, className }: { to: string; className?: string }) {
  const navigate = useNavigate();
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Back"
      className={className}
      onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate(to))}
    >
      <ChevronLeftIcon className="size-6" />
    </Button>
  );
}

/**
 * The page title (UX_PLAN U4.3, §5.2). On a phone: a large 34 px title in the page and a
 * translucent bar fixed under the status bar holding Back, the actions, and a 17 px copy of the
 * title that fades in once the large one has scrolled under it (an IntersectionObserver; the
 * copy is `aria-hidden`, so each page has one heading). On tablets and the desktop: a plain title
 * row. The sync banner (offline, or a failed refresh) sits right below it.
 */
export function LargeTitleHeader({ title, back, actions }: HeaderProps) {
  const { layout } = useLayout();
  if (layout !== 'phone') {
    return (
      <>
        <header className="flex min-h-16 items-center gap-2 py-3">
          {back ? <BackButton to={back} className="-ml-3" /> : null}
          <h1 className="flex-1 truncate text-2xl font-semibold tracking-tight">{title}</h1>
          {actions}
        </header>
        <SyncBanner />
      </>
    );
  }
  return <PhoneHeader title={title} back={back} actions={actions} />;
}

function PhoneHeader({ title, back, actions }: HeaderProps) {
  const barRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const bar = barRef.current;
    const heading = titleRef.current;
    if (!bar || !heading || typeof IntersectionObserver === 'undefined') return;
    // The bar's height includes the status bar inset, which `rootMargin` can't read from CSS.
    const top = Math.round(bar.getBoundingClientRect().height);
    const io = new IntersectionObserver(([entry]) => setCollapsed(!entry!.isIntersecting), {
      rootMargin: `-${top}px 0px 0px 0px`,
    });
    io.observe(heading);
    return () => io.disconnect();
  }, []);

  return (
    <>
      <div
        ref={barRef}
        data-testid="compact-bar"
        data-collapsed={collapsed || undefined}
        className={cn(
          'app-bar fixed inset-x-0 top-0 z-30 pt-safe [view-transition-name:app-bar]',
          'border-b border-transparent bg-background/80 backdrop-blur-xl backdrop-saturate-150',
          'transition-colors duration-fast ease-app data-collapsed:border-border/60',
        )}
      >
        <div className="relative flex h-12 items-center gap-1 px-2">
          {back ? <BackButton to={back} /> : null}
          <span
            aria-hidden
            className={cn(
              'pointer-events-none absolute inset-x-24 truncate text-center text-[17px] font-semibold opacity-0',
              'transition-opacity duration-fast ease-app',
              collapsed && 'opacity-100',
            )}
          >
            {title}
          </span>
          <div className="ml-auto flex items-center gap-1">{actions}</div>
        </div>
      </div>
      <header className="pt-12">
        <h1
          ref={titleRef}
          className="pt-1 pb-2 text-[34px] leading-[41px] font-bold tracking-tight break-words"
        >
          {title}
        </h1>
      </header>
      <SyncBanner />
    </>
  );
}

export function SectionTitle({
  children,
  action,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="mt-6 mb-2 flex items-center justify-between">
      <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">
        {children}
      </h2>
      {action}
    </div>
  );
}
