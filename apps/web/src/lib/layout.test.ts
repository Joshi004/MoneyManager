import { describe, expect, it } from 'vitest';
import { layoutFor } from './layout';

describe('layoutFor', () => {
  it('is the phone layout below 640 px wide', () => {
    expect(layoutFor(390, 844)).toBe('phone');
    expect(layoutFor(430, 932)).toBe('phone');
    expect(layoutFor(639, 1000)).toBe('phone');
  });
  it('is the phone layout on a short screen (a phone held sideways)', () => {
    expect(layoutFor(932, 430)).toBe('phone');
    expect(layoutFor(1200, 499)).toBe('phone');
  });
  it('is the tablet layout from 640 to 1023 px', () => {
    expect(layoutFor(640, 900)).toBe('tablet');
    expect(layoutFor(800, 900)).toBe('tablet');
    expect(layoutFor(1023, 768)).toBe('tablet');
  });
  it('is the desktop layout from 1024 px', () => {
    expect(layoutFor(1024, 768)).toBe('desktop');
    expect(layoutFor(1440, 900)).toBe('desktop');
  });
});
