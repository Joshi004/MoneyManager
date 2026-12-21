import type * as React from 'react';
import { cn } from '@/lib/utils';

/** 16 px text or more, so iOS never zooms into a field (§4 principle 8). */
export const fieldClass =
  'flex h-11 w-full min-w-0 rounded-xl border border-input bg-card px-3 text-base outline-none transition-[color,box-shadow] duration-fast placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20';

function Input({ className, ...props }: React.ComponentProps<'input'>) {
  return <input data-slot="input" className={cn(fieldClass, className)} {...props} />;
}

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(fieldClass, 'h-auto min-h-20 py-2', className)}
      {...props}
    />
  );
}

/** Native select: the best picker on iPhone. */
function NativeSelect({ className, children, ...props }: React.ComponentProps<'select'>) {
  return (
    <select
      data-slot="select"
      className={cn(fieldClass, 'appearance-auto pr-8', className)}
      {...props}
    >
      {children}
    </select>
  );
}

function Label({ className, ...props }: React.ComponentProps<'label'>) {
  return <label className={cn('text-sm font-medium leading-none', className)} {...props} />;
}

export { Input, Label, NativeSelect, Textarea };
