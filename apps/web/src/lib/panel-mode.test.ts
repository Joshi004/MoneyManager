import { describe, expect, it } from 'vitest';
import { panelModeFor } from './panel-mode';

describe('panelModeFor', () => {
  it('is a sheet on phones', () => {
    expect(panelModeFor(430, 932)).toBe('sheet');
    expect(panelModeFor(639, 900)).toBe('sheet');
  });
  it('is a sheet on a short screen, such as a phone in landscape', () => {
    expect(panelModeFor(932, 430)).toBe('sheet');
  });
  it('is a dialog on tablets and a side panel (where asked) on the desktop', () => {
    expect(panelModeFor(640, 900)).toBe('dialog');
    expect(panelModeFor(1023, 768)).toBe('dialog');
    expect(panelModeFor(1024, 768)).toBe('side');
    expect(panelModeFor(1440, 900)).toBe('side');
  });
});
