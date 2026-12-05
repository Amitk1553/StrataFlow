import { describe, expect, it } from 'vitest';
import { validatePartialApproval } from '../../src/domain/approval.js';
import { transitionStatus } from '../../src/domain/state-machine.js';

const r = (startM, endM) => ({ startM, endM });

describe('inspection decisions', () => {
  it('derives the panel decision and remaining revision range', () => {
    expect(validatePartialApproval([r(10000, 10500)], [r(10000, 10300)], '  Rework required  ')).toEqual({
      status: 'PARTLY_APPROVED', approvedRanges: [r(10000, 10300)],
      rejectedRanges: [r(10300, 10500)], decisionReason: 'Rework required'
    });
  });
  it('returns every rejected stretch for unsorted disjoint requests', () => {
    const decision = validatePartialApproval([r(20, 30), r(0, 10)], [r(27, 30), r(2, 5)], 'Rework');
    expect(decision.rejectedRanges).toEqual([r(0, 2), r(5, 10), r(20, 27)]);
    expect(decision.approvedRanges).toEqual([r(2, 5), r(27, 30)]);
  });
  it('recognises full approval across touching request and approval boundaries', () => {
    expect(validatePartialApproval([r(5, 10), r(0, 5)], [r(7, 10), r(0, 7)])).toEqual({
      status: 'APPROVED', approvedRanges: [r(0, 10)], rejectedRanges: [], decisionReason: null
    });
  });
  it('derives full rejection from an empty approval', () => {
    expect(validatePartialApproval([r(0, 5)], [], 'Failed inspection')).toEqual({
      status: 'REJECTED', approvedRanges: [], rejectedRanges: [r(0, 5)], decisionReason: 'Failed inspection'
    });
  });
  it('rejects an approval crossing an unrequested gap or extending beyond the request', () => {
    for (const approved of [[r(4, 11)], [r(14, 16)], [r(0, 1)]]) {
      expect(() => validatePartialApproval([r(2, 5), r(10, 15)], approved, 'Rework')).toThrow(/inside/);
    }
  });
  it('rejects overlapping approvals and malformed requests', () => {
    expect(() => validatePartialApproval([r(0, 10)], [r(4, 7), r(0, 5)])).toThrow(/overlap/);
    for (const requested of [[], [r(4, 6), r(0, 5)], [r(3, 3)]]) {
      expect(() => validatePartialApproval(requested, [], 'Rework')).toThrow();
    }
    expect(() => validatePartialApproval([r(0, 5)], null, 'Rework')).toThrow();
  });
  it('requires a text reason whenever anything is rejected', () => {
    for (const reason of [undefined, null, '', '  ', 7]) {
      for (const approved of [[], [r(0, 3)]]) {
        expect(() => validatePartialApproval([r(0, 5)], approved, reason)).toThrow(/reason/i);
      }
    }
  });
});

describe('revision state machine', () => {
  const allowed = {
    DRAFT: { SUBMITTED: 'CONTRACTOR' },
    SUBMITTED: { SCHEDULED: 'ENGINEER' },
    SCHEDULED: { INSPECTED: 'ENGINEER' },
    INSPECTED: { APPROVED: 'ENGINEER', PARTLY_APPROVED: 'ENGINEER', REJECTED: 'ENGINEER' },
    APPROVED: {}, REJECTED: {}, PARTLY_APPROVED: {}
  };
  it.each(Object.keys(allowed))('checks every destination and role from %s', current => {
    for (const next of Object.keys(allowed)) {
      for (const role of ['ADMIN', 'PROJECT_MANAGER', 'CONTRACTOR', 'ENGINEER']) {
        if (allowed[current][next] === role) expect(transitionStatus(current, next, role)).toBe(next);
        else expect(() => transitionStatus(current, next, role)).toThrow();
      }
    }
  });
  it('explains invalid roles and unknown states', () => {
    expect(() => transitionStatus('DRAFT', 'SUBMITTED', 'guest')).toThrow(/Only CONTRACTOR/);
    expect(() => transitionStatus('unknown', 'DRAFT', 'ENGINEER')).toThrow(/Cannot transition/);
    expect(() => transitionStatus('DRAFT', null, 'CONTRACTOR')).toThrow(/Cannot transition/);
  });
});
