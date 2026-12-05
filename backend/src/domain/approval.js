import { hasOverlap, mergeRanges, subtractRanges } from './ranges.js';

/** Validate the engineer's approved ranges and derive the decision and all rejected pieces.
 * @param {import('./ranges.js').Range[]} requestedRanges
 * @param {import('./ranges.js').Range[]} approvedRanges
 * @param {string|null} [reason]
 */
export function validatePartialApproval(requestedRanges, approvedRanges, reason) {
  if (hasOverlap(requestedRanges) || requestedRanges.length === 0) {
    throw new RangeError('Requested ranges must be nonempty and free of overlaps.');
  }
  if (hasOverlap(approvedRanges)) throw new RangeError('Approved ranges must not overlap.');
  const approved = mergeRanges(approvedRanges);
  if (subtractRanges(approved, requestedRanges).length) {
    throw new RangeError('Approved ranges must lie entirely inside the requested work.');
  }
  const rejected = subtractRanges(requestedRanges, approved);
  if (reason != null && typeof reason !== 'string') throw new TypeError('Reason must be text.');
  const decisionReason = reason?.trim() || null;
  if (rejected.length && !decisionReason) throw new Error('A reason is required for rejected work.');

  let status = 'APPROVED';
  if (!approved.length) status = 'REJECTED';
  else if (rejected.length) status = 'PARTLY_APPROVED';
  return { status, approvedRanges: approved, rejectedRanges: rejected, decisionReason };
}
