import { describe, expect, it } from 'vitest';
import { cn } from './utils';

describe('cn', () => {
  it('keeps a text size beside a text colour', () => {
    expect(cn('text-footnote text-muted-foreground')).toBe('text-footnote text-muted-foreground');
    expect(cn('text-headline', 'text-income-strong')).toBe('text-headline text-income-strong');
    expect(cn('text-card-foreground', 'text-subhead')).toBe('text-card-foreground text-subhead');
  });

  it('keeps the last of two sizes', () => {
    expect(cn('text-body', 'text-footnote')).toBe('text-footnote');
    expect(cn('text-lg font-semibold', 'text-title')).toBe('font-semibold text-title');
    expect(cn('text-sm', 'pointer-fine:text-caption', 'pointer-fine:text-footnote')).toBe(
      'text-sm pointer-fine:text-footnote',
    );
  });

  it('keeps the last of two colours', () => {
    expect(cn('text-income text-over')).toBe('text-over');
  });
});
