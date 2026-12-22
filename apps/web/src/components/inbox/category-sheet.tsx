import type { Category, TxnType } from '@mm/core';
import { CategoryPicker } from '@/components/transaction-form/category-picker';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';

/**
 * An Inbox card's quick fix for its category (UX_PLAN U8.2): the Add form's picker, expanded, in
 * a sheet. A category without sub-categories (or a sub-category, or Other) picks and closes.
 */
export function CategorySheet({
  open,
  onOpenChange,
  type,
  categories,
  value,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  type: TxnType;
  categories: readonly Category[];
  value: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <ResponsivePanel open={open} onOpenChange={onOpenChange} detents="medium-large">
      <PanelContent>
        <PanelHeader>
          <PanelTitle>Category</PanelTitle>
          <PanelDescription className="sr-only">Pick the category.</PanelDescription>
        </PanelHeader>
        <CategoryPicker
          type={type}
          categories={categories}
          value={value}
          onChange={onSelect}
          suggested={[]}
          expanded
          onExpandedChange={(expanded) => {
            if (!expanded) onOpenChange(false);
          }}
        />
      </PanelContent>
    </ResponsivePanel>
  );
}
