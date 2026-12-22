/**
 * The look of a Base UI `Menu` (the ⋯ "More actions" menus): its popup and its items, ≥ 44 px
 * with touch, 32 px with a fine pointer. Shared by the transaction form, the Transactions list's
 * options and the account page (UX_PLAN U10).
 */
export const MENU_POPUP =
  'min-w-48 rounded-xl bg-popover p-1 text-popover-foreground shadow-popover outline-none transition-[opacity,scale] duration-fast data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:opacity-0';

export const MENU_ITEM =
  'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-body outline-none select-none data-highlighted:bg-accent data-disabled:cursor-default data-disabled:opacity-50 pointer-fine:min-h-8 [&_svg]:size-4';
