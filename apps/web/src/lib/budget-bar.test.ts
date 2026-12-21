import { describe, expect, it } from 'vitest';
import { barGeometry } from './budget-bar';

describe('barGeometry', () => {
  it('fills to spent ÷ limit with the tick at the expected point', () => {
    expect(barGeometry(820000, 1000000, 700000)).toEqual({ fill: 82, tick: 70, over: false });
  });
  it('rounds to a tenth of a percent', () => {
    expect(barGeometry(1, 3)).toEqual({ fill: 33.3, tick: null, over: false });
  });
  it('caps the fill at the limit and marks it over', () => {
    expect(barGeometry(1500, 1000, 1000)).toEqual({ fill: 100, tick: 100, over: true });
  });
  it('treats spending exactly at the limit as not over', () => {
    expect(barGeometry(1000, 1000).over).toBe(false);
  });
  it('never fills below zero (refunds above expenses)', () => {
    expect(barGeometry(-500, 1000).fill).toBe(0);
  });
  it('handles a zero limit', () => {
    expect(barGeometry(0, 0)).toEqual({ fill: 0, tick: null, over: false });
    expect(barGeometry(10, 0)).toEqual({ fill: 100, tick: null, over: true });
  });
});
