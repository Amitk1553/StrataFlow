import { assertMetres } from './chainage.js';

/** @typedef {{startM: number, endM: number}} Range A half-open interval in metres. */

/** Validate endpoints and return a copy so sorting and merging leave the input untouched. */
function copyRange(range) {
  assertMetres(range?.startM);
  assertMetres(range?.endM);
  if (range.startM >= range.endM) throw new RangeError('Range start must be before its end.');
  return { startM: range.startM, endM: range.endM };
}

/** Return validated copies ordered by start position. */
function sortedRanges(ranges) {
  if (!Array.isArray(ranges)) throw new TypeError('Expected an array of ranges.');
  return Array.from(ranges, copyRange).sort((a, b) => a.startM - b.startM);
}

/** True if two valid ranges share at least one metre. */
export function overlaps(left, right) {
  const a = copyRange(left);
  const b = copyRange(right);
  return a.startM < b.endM && b.startM < a.endM;
}

/** True if any pair in an unordered list shares at least one metre. */
export function hasOverlap(ranges) {
  const sorted = sortedRanges(ranges);
  return sorted.some((range, i) => i > 0 && range.startM < sorted[i - 1].endM);
}

/** Return the union as sorted ranges, joining adjacent and overlapping pieces.
 * @param {Range[]} ranges
 * @returns {Range[]}
 */
export function mergeRanges(ranges) {
  const merged = [];
  for (const range of sortedRanges(ranges)) {
    const previous = merged.at(-1);
    if (previous && range.startM <= previous.endM) {
      previous.endM = Math.max(previous.endM, range.endM);
    } else {
      merged.push(range);
    }
  }
  return merged;
}

/** Return the number of distinct metres covered by the ranges. */
export function unionLength(ranges) {
  return mergeRanges(ranges).reduce((sum, range) => sum + range.endM - range.startM, 0);
}

/** Return the parts of the source union left after removing the cut union.
 * @param {Range[]} source
 * @param {Range[]} cuts
 * @returns {Range[]}
 */
export function subtractRanges(source, cuts) {
  const removed = mergeRanges(cuts);
  const remaining = [];
  let index = 0;
  for (const { startM, endM } of mergeRanges(source)) {
    let cursor = startM;
    while (index < removed.length && removed[index].startM < endM) {
      const cut = removed[index];
      if (cut.startM > cursor) remaining.push({ startM: cursor, endM: cut.startM });
      cursor = Math.max(cursor, cut.endM);
      // A cut can extend across the gap into the next source range.
      if (cursor >= endM) break;
      index++;
    }
    if (cursor < endM) remaining.push({ startM: cursor, endM });
  }
  return remaining;
}

/** Find every requested stretch missing from the supplied coverage. */
export function findGaps(requested, covered) {
  return subtractRanges(requested, covered);
}
