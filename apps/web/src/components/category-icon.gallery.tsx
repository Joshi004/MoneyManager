import {
  STARTER_CATEGORIES,
  type Category,
  type CategoryColor,
  type CategoryIcon as CategoryIconKey,
} from '@mm/core';
import { useState } from 'react';
import { Case } from '@/dev/case';
import { CategoryIcon } from './category-icon';
import { CategoryStylePicker } from './category-style-picker';

export const title = 'Category icon';

const all: Category[] = STARTER_CATEGORIES.map((c) => ({
  ...c,
  archivedAt: null,
  createdAt: '',
  updatedAt: '',
  deletedAt: null,
}));

export default function CategoryIconGallery() {
  const [icon, setIcon] = useState<CategoryIconKey>('utensils');
  const [color, setColor] = useState<CategoryColor>('c2');
  const tops = all.filter((c) => c.parentId === null);
  return (
    <>
      <Case name="Sizes 24, 32, 40">
        <div className="flex items-center gap-3">
          {([24, 32, 40] as const).map((size) => (
            <CategoryIcon key={size} style={{ icon: 'utensils', color: 'c2' }} size={size} />
          ))}
        </div>
      </Case>
      <Case name="Starter categories, sub-categories in their parent's colour">
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-2">
          {tops.map((c) => (
            <li key={c.id} className="flex items-center gap-2 text-sm">
              <CategoryIcon category={c} all={all} size={32} />
              <span className="truncate">{c.name}</span>
              {all
                .filter((s) => s.parentId === c.id)
                .map((s) => (
                  <CategoryIcon key={s.id} category={s} all={all} size={24} />
                ))}
            </li>
          ))}
        </ul>
      </Case>
      <Case name="Picker">
        <div className="max-w-md">
          <CategoryStylePicker
            icon={icon}
            onIconChange={setIcon}
            color={color}
            onColorChange={setColor}
            tileColor={color}
          />
        </div>
      </Case>
    </>
  );
}
