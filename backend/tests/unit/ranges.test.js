import { describe, expect, it } from 'vitest';
import { formatChainage, parseChainage } from '../../src/domain/chainage.js';
import { findGaps, hasOverlap, mergeRanges, overlaps, subtractRanges, unionLength } from '../../src/domain/ranges.js';

const r = (startM, endM) => ({ startM, endM });

describe('chainage', () => {
  it.each([['0+000', 0], ['0+001', 1], ['1+000', 1000], ['10+005', 10005], ['20+000', 20000]])(
    'round trips %s', (text, metres) => {
      expect(parseChainage(text)).toBe(metres);
      expect(formatChainage(metres)).toBe(text);
    });
  it('rejects malformed chainage and out-of-package positions', () => {
    for (const value of [null, 10500, '10500', ' 1+000', '1+000\n', '01+000', '1+5', '1+1000', '-1+500', '20+001']) {
      expect(() => parseChainage(value)).toThrow();
    }
    for (const metres of ['100', null, -1, 1.5, NaN, Infinity, 20001]) {
      expect(() => formatChainage(metres)).toThrow();
    }
  });
});

describe('half-open intervals', () => {
  it('detects overlaps symmetrically, including duplicate and nested ranges', () => {
    for (const [a, b, expected] of [
      [r(0, 5), r(5, 10), false], [r(0, 5), r(6, 10), false],
      [r(0, 5), r(4, 10), true], [r(3, 8), r(3, 8), true], [r(0, 10), r(4, 5), true]
    ]) {
      expect(overlaps(a, b)).toBe(expected);
      expect(overlaps(b, a)).toBe(expected);
      expect(hasOverlap([b, a])).toBe(expected);
    }
  });
  it('merges unsorted, touching and nested ranges without mutating input or double counting', () => {
    const input = Object.freeze([r(20, 25), r(10, 15), r(0, 7), r(5, 10), r(3, 4)].map(Object.freeze));
    expect(mergeRanges(input)).toEqual([r(0, 15), r(20, 25)]);
    expect(unionLength(input)).toBe(20);
  });
  it('finds the panel gap and ignores coverage outside the request', () => {
    expect(findGaps([r(10000, 11000)], [r(10700, 12000), r(9000, 10500)]))
      .toEqual([r(10500, 10700)]);
  });
  it('finds leading, interior and trailing gaps in disjoint requests', () => {
    expect(findGaps([r(30, 40), r(0, 20)], [r(12, 35), r(6, 8), r(5, 7)]))
      .toEqual([r(0, 5), r(8, 12), r(35, 40)]);
  });
  it('clips spanning cuts and preserves gaps between requested ranges', () => {
    expect(subtractRanges([r(20, 30), r(40, 50), r(0, 10)], [r(5, 45)])).toEqual([r(0, 5), r(45, 50)]);
    expect(subtractRanges([r(5, 10)], [r(0, 5), r(10, 20)])).toEqual([r(5, 10)]);
    expect(findGaps([r(0, 10)], [r(5, 10), r(0, 5)])).toEqual([]);
  });
  it('supports empty sets', () => {
    expect(mergeRanges([])).toEqual([]);
    expect(unionLength([])).toBe(0);
    expect(hasOverlap([])).toBe(false);
    expect(findGaps([], [r(0, 5)])).toEqual([]);
    expect(findGaps([r(0, 5)], [])).toEqual([r(0, 5)]);
  });
  it('rejects invalid ranges even when the other set is empty', () => {
    for (const bad of [null, {}, [null], [r(3, 3)], [r(3, 2)], [r(-1, 3)], [r(2, 20001)], [r(1.5, 2)], [r('1', 2)]]) {
      expect(() => mergeRanges(bad)).toThrow();
      expect(() => unionLength(bad)).toThrow();
      expect(() => hasOverlap(bad)).toThrow();
      expect(() => subtractRanges([], bad)).toThrow();
      expect(() => findGaps(bad, [])).toThrow();
    }
    expect(() => overlaps(r(0, 1), r(2, 2))).toThrow();
  });
});
