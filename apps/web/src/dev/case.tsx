import type * as React from 'react';

/** A labelled case inside a gallery entry (see dev/gallery.tsx). */
export function Case({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="mb-5">
      <h3 className="mb-2 text-footnote font-medium text-muted-foreground uppercase">{name}</h3>
      {children}
    </div>
  );
}
