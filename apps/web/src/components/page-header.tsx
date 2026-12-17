import { ChevronLeftIcon } from 'lucide-react';
import type * as React from 'react';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';

export function PageHeader({
  title,
  back,
  actions,
}: {
  title: string;
  /** Show a back button (goes back in history, or to `back` if there is none). */
  back?: string;
  actions?: React.ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <header className="flex min-h-16 items-center gap-2 py-3">
      {back ? (
        <Button
          variant="ghost"
          size="icon"
          aria-label="Back"
          className="-ml-3"
          onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate(back))}
        >
          <ChevronLeftIcon className="size-6" />
        </Button>
      ) : null}
      <h1 className="flex-1 truncate text-2xl font-semibold tracking-tight">{title}</h1>
      {actions}
    </header>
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
