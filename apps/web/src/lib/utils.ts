import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * The app's type scale (`--text-*` in index.css; keep the two lists the same). tailwind-merge
 * doesn't know these names and would take `text-footnote` for a colour, so
 * `cn('text-footnote text-muted-foreground')` lost the size (U16): they join the font-size group.
 */
const TEXT_SIZES = [
  'large-title',
  'title',
  'headline',
  'body',
  'subhead',
  'footnote',
  'caption',
] as const;

const twMerge = extendTailwindMerge({
  extend: { classGroups: { 'font-size': [{ text: [...TEXT_SIZES] }] } },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
