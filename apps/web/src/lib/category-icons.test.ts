import { CATEGORY_COLORS, CATEGORY_ICONS } from '@mm/core';
import { describe, expect, it } from 'vitest';
import { CATEGORY_COLOR_BG, CATEGORY_ICON_COMPONENTS, iconLabel } from './category-icons';

describe('category icons', () => {
  it('has a component for every curated key and a class for every colour', () => {
    for (const key of CATEGORY_ICONS) expect(CATEGORY_ICON_COMPONENTS[key]).toBeDefined();
    for (const c of CATEGORY_COLORS) expect(CATEGORY_COLOR_BG[c]).toMatch(/^bg-cat-\d+$/);
  });

  it('names an icon in words for the picker', () => {
    expect(iconLabel('shopping-cart')).toBe('Shopping cart');
    expect(iconLabel('gamepad-2')).toBe('Gamepad');
    expect(iconLabel('building-2')).toBe('Building');
  });
});
