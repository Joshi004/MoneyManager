import { describe, expect, it } from 'vitest';
import { PANEL_STATE_KEY, isPanelEntry, panelEntryId, withPanelEntry } from './use-back-to-close';

describe('panel history entries', () => {
  it("keeps the router's state and adds the panel's id", () => {
    const routerState = { usr: null, key: 'abc', idx: 3 };
    expect(withPanelEntry(routerState, 'p1')).toEqual({ ...routerState, [PANEL_STATE_KEY]: 'p1' });
  });
  it('starts from an empty state when there is none', () => {
    expect(withPanelEntry(null, 'p1')).toEqual({ [PANEL_STATE_KEY]: 'p1' });
  });
  it("a nested panel's entry replaces the id, so only the top panel owns the entry", () => {
    const outer = withPanelEntry({ idx: 1 }, 'outer');
    const inner = withPanelEntry(outer, 'inner');
    expect(isPanelEntry(inner, 'inner')).toBe(true);
    expect(isPanelEntry(inner, 'outer')).toBe(false);
    expect(isPanelEntry(outer, 'outer')).toBe(true);
  });
  it('recognises only its own entry', () => {
    expect(isPanelEntry({ idx: 1 }, 'p1')).toBe(false);
    expect(isPanelEntry(null, 'p1')).toBe(false);
    expect(isPanelEntry('x', 'p1')).toBe(false);
  });
});

describe('panelEntryId', () => {
  it('names the panel whose entry is current, else null', () => {
    expect(panelEntryId(withPanelEntry({ idx: 2 }, 'p1'))).toBe('p1');
    expect(panelEntryId({ idx: 2 })).toBeNull();
    expect(panelEntryId(null)).toBeNull();
  });
});
