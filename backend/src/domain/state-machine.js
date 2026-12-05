const transitions = [
  ['DRAFT', 'SUBMITTED', 'CONTRACTOR'],
  ['SUBMITTED', 'SCHEDULED', 'ENGINEER'],
  ['SCHEDULED', 'INSPECTED', 'ENGINEER'],
  ['INSPECTED', 'APPROVED', 'ENGINEER'],
  ['INSPECTED', 'REJECTED', 'ENGINEER'],
  ['INSPECTED', 'PARTLY_APPROVED', 'ENGINEER']
];

/** Return the next revision status or throw with the reason the transition is forbidden.
 * @param {string} current Current revision status.
 * @param {string} next Requested status, derived from approved ranges for decisions.
 * @param {string} role Authenticated actor's role.
 * @returns {string}
 */
export function transitionStatus(current, next, role) {
  const edge = transitions.find(([from, to]) => from === current && to === next);
  if (!edge) throw new Error(`Cannot transition from ${current} to ${next}.`);
  if (role !== edge[2]) throw new Error(`Only ${edge[2]} can transition from ${current} to ${next}.`);
  return next;
}
