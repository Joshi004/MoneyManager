import { categoryStyle, type Category, type CategoryStyle } from '@mm/core';
import { CATEGORY_COLOR_BG, CATEGORY_ICON_COMPONENTS } from '@/lib/category-icons';
import { cn } from '@/lib/utils';

const SIZE = {
  24: 'size-6 rounded-md [&_svg]:size-3.5',
  32: 'size-8 rounded-lg [&_svg]:size-4',
  40: 'size-10 rounded-xl [&_svg]:size-5',
} as const;

/**
 * A category's icon on its colour tile (SPEC §6.2; UX_PLAN.md U3.5). Pass the category with the
 * list its parent is in (`categoryStyle` resolves suggestions and the parent's colour), or a
 * resolved `style`. Decorative: the row's text names the category.
 */
export function CategoryIcon({
  category,
  all,
  style,
  size = 40,
  className,
}: {
  category?: Category | undefined;
  all?: readonly Category[];
  style?: CategoryStyle;
  size?: keyof typeof SIZE;
  className?: string;
}) {
  const resolved =
    style ??
    (category ? categoryStyle(category, all ?? []) : { icon: 'circle-help', color: 'c12' });
  const Icon = CATEGORY_ICON_COMPONENTS[resolved.icon];
  return (
    <span
      aria-hidden
      data-testid="category-icon"
      data-icon={resolved.icon}
      data-color={resolved.color}
      className={cn(
        'inline-flex shrink-0 items-center justify-center text-white',
        SIZE[size],
        CATEGORY_COLOR_BG[resolved.color],
        className,
      )}
    >
      <Icon strokeWidth={2.25} />
    </span>
  );
}
