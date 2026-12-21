import {
  CATEGORY_COLORS,
  CATEGORY_ICONS,
  type CategoryColor,
  type CategoryIcon as CategoryIconKey,
} from '@mm/core';
import { CATEGORY_COLOR_BG, CATEGORY_ICON_COMPONENTS, iconLabel } from '@/lib/category-icons';
import { cn } from '@/lib/utils';

/**
 * Icon grid and colour swatches for a category (SPEC §6.2, v0.30, v0.32; UX_PLAN.md U3.5).
 * Native radios, so Tab reaches the chosen one and the arrow keys move the choice. `color` is
 * omitted for a sub-category: it shares its parent's colour, shown on its tiles.
 */
export function CategoryStylePicker({
  icon,
  onIconChange,
  color,
  onColorChange,
  tileColor,
}: {
  icon: CategoryIconKey;
  onIconChange: (icon: CategoryIconKey) => void;
  color?: CategoryColor | undefined;
  onColorChange?: ((color: CategoryColor) => void) | undefined;
  /** The colour the icon tiles show (the parent's, for a sub-category). */
  tileColor: CategoryColor;
}) {
  return (
    <div className="space-y-4">
      {color && onColorChange ? (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Colour</legend>
          <div className="grid grid-cols-6 gap-2">
            {CATEGORY_COLORS.map((c, i) => (
              <label
                key={c}
                className="relative flex size-11 cursor-pointer items-center justify-center justify-self-center"
              >
                <input
                  type="radio"
                  name="category-color"
                  value={c}
                  checked={color === c}
                  onChange={() => onColorChange(c)}
                  className="peer absolute inset-0 z-10 m-0 cursor-pointer appearance-none opacity-0"
                />
                <span className="sr-only">Colour {i + 1}</span>
                <span
                  aria-hidden
                  className={cn(
                    'size-8 rounded-full ring-offset-2 ring-offset-popover peer-checked:ring-[3px] peer-checked:ring-foreground peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring',
                    CATEGORY_COLOR_BG[c],
                  )}
                />
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Icon</legend>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1">
          {CATEGORY_ICONS.map((key) => {
            const Icon = CATEGORY_ICON_COMPONENTS[key];
            const checked = icon === key;
            return (
              <label
                key={key}
                className="relative flex size-11 cursor-pointer items-center justify-center justify-self-center rounded-xl"
              >
                <input
                  type="radio"
                  name="category-icon"
                  value={key}
                  checked={checked}
                  onChange={() => onIconChange(key)}
                  className="peer absolute inset-0 z-10 m-0 cursor-pointer appearance-none opacity-0"
                />
                <span className="sr-only">{iconLabel(key)}</span>
                <span
                  aria-hidden
                  className={cn(
                    'flex size-9 items-center justify-center rounded-lg text-foreground peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring',
                    checked ? cn(CATEGORY_COLOR_BG[tileColor], 'text-white') : 'bg-secondary',
                  )}
                >
                  <Icon className="size-5" />
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}
