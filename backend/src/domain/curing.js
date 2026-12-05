import { mergeRanges } from './ranges.js';

/** Intersect the request with approved stretches that are still curing.
 * Approved segments in one package and layer are disjoint by database constraint.
 * @param {{startM:number,endM:number}[]} requested
 * @param {{startM:number,endM:number,approvedAt:Date}[]} approvals
 * @param {number} waitingHours Elapsed hours from each segment's approval.
 * @param {Date} now Submission instant, inclusive at the curing deadline.
 */
export function curingRanges(requested, approvals, waitingHours, now) {
  const pending = approvals.map(row => ({ ...row, deadline: +row.approvedAt + waitingHours * 3600000 }))
    .filter(row => row.deadline > +now).sort((a, b) => a.startM - b.startM);
  const result = [];
  let i = 0;
  for (const range of mergeRanges(requested)) {
    while (i < pending.length && pending[i].endM <= range.startM) i++;
    for (let j = i; j < pending.length && pending[j].startM < range.endM; j++) {
      const row = pending[j];
      const startM = Math.max(range.startM, row.startM);
      const endM = Math.min(range.endM, row.endM);
      const eligibleAt = new Date(row.deadline).toISOString();
      const prior = result.at(-1);
      if (prior?.endM === startM && prior.eligibleAt === eligibleAt) prior.endM = endM;
      else result.push({ startM, endM, eligibleAt });
    }
  }
  return result;
}
