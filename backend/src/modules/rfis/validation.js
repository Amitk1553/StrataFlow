import { z } from 'zod';
import { hasOverlap, mergeRanges } from '../../domain/ranges.js';
export const rfiId = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().max(2147483647));
export const revisionNo = z.string().regex(/^(0|[1-9]\d*)$/).transform(Number).pipe(z.int().max(2147483647));

const metres = z.int().min(0).max(20000);
const range = z.strictObject({ startM: metres, endM: metres })
  .refine(r => r.startM < r.endM, 'Range start must be before its end.');
const requestedRanges = z.array(range).min(1).transform((ranges, ctx) => {
  if (hasOverlap(ranges)) {
    ctx.addIssue({ code: 'custom', message: 'Requested ranges overlap.' });
    return z.NEVER;
  }
  return mergeRanges(ranges);
});
const description = z.string().trim().min(1);
export const createBody = z.strictObject({ layerId: z.int().positive().max(2147483647), description, requestedRanges });
export const versionBody = z.strictObject({ expectedVersion: z.int().min(0).max(2147483647) });
export const editBody = versionBody.extend({ description: description.optional(), requestedRanges: requestedRanges.optional() })
  .refine(data => data.description !== undefined || data.requestedRanges !== undefined, 'Provide draft changes.');
export const scheduleBody = versionBody.extend({ scheduledAt: z.iso.datetime({ offset: true }).optional() });
export const decisionBody = versionBody.extend({ approvedRanges: z.array(range), reason: z.string().optional() });
