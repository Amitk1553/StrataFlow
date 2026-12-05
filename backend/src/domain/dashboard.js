import { subtractRanges, unionLength } from './ranges.js';

const day = 86400000;
const precedence = ['APPROVED', 'PENDING', 'REJECTED'];

/** Partition a layer at segment endpoints. Include all covering RFI ids for drill-down. */
export function stripPieces(lengthM, segments) {
  const events = new Map([[0, []], [lengthM, []]]);
  for (const segment of segments) {
    if (!precedence.includes(segment.state)) continue;
    for (const [position, add] of [[segment.startM, true], [segment.endM, false]]) {
      if (!events.has(position)) events.set(position, []);
      events.get(position).push({ segment, add });
    }
  }
  const points = [...events.keys()].sort((a, b) => a - b);
  const active = new Set();
  const pieces = [];
  for (const [i, startM] of points.slice(0, -1).entries()) {
    for (const { segment, add } of events.get(startM)) {
      if (add) active.add(segment);
      else active.delete(segment);
    }
    const covering = [...active];
    const state = precedence.find(s => covering.some(row => row.state === s));
    const status = state === 'PENDING' ? 'UNDER_INSPECTION' : state ?? 'NOT_STARTED';
    const rfiIds = [...new Set(covering.map(row => row.rfiId))].sort((a, b) => a - b);
    const endM = points[i + 1];
    const previous = pieces.at(-1);
    if (previous?.status === status && previous.rfiIds.length === rfiIds.length &&
        rfiIds.every((id, j) => id === previous.rfiIds[j])) previous.endM = endM;
    else pieces.push({ startM, endM, status, rfiIds });
  }
  return pieces;
}

/** Old approved stretches still uncovered by pending or approved work on the next layer. */
export function stuckRanges(segments, nextSegments, now) {
  const cutoff = now.getTime() - 30 * day;
  const old = segments.filter(row => row.state === 'APPROVED' && row.approvedAt.getTime() < cutoff);
  return subtractRanges(old, nextSegments.filter(row => ['PENDING', 'APPROVED'].includes(row.state)));
}

/** First day of the UTC month containing date, with an optional month offset. */
function monthStart(date, offset = 0) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1));
}

/** Monthly cumulative targets and actuals plus delay at the supplied instant.
 * Plans are monthly increments. Interpolation uses actual UTC month lengths.
 */
export function plannedActual(plans, segments, now) {
  const approved = segments.filter(row => row.state === 'APPROVED' && row.approvedAt <= now)
    .sort((a, b) => a.approvedAt - b.approvedAt);
  const months = new Map(plans.map(row => [+monthStart(row.month), Math.round(Number(row.plannedKm) * 1000)]));
  const todayM = unionLength(approved);
  const first = Math.min(+monthStart(now), ...months.keys(), ...(approved.length ? [+monthStart(approved[0].approvedAt)] : []));
  const last = Math.max(+monthStart(now), ...months.keys());
  let cumulativeM = 0;
  let plannedNowM = 0;
  let firstReached;
  let index = 0;
  let actualM = 0;
  const series = [];
  for (let start = new Date(first); +start <= last; start = monthStart(start, 1)) {
    const end = monthStart(start, 1);
    const increment = months.get(+start) ?? 0;
    const duration = end - start;
    const fraction = Math.max(0, Math.min(1, (now - start) / duration));
    plannedNowM += fraction * increment;
    if (firstReached === undefined && increment > 0 && todayM <= cumulativeM + increment) {
      firstReached = +start + duration * (todayM - cumulativeM) / increment;
    }
    cumulativeM += increment;
    const previous = index;
    while (index < approved.length && approved[index].approvedAt < end) index++;
    if (index !== previous) actualM = unionLength(approved.slice(0, index));
    series.push({ month: start.toISOString().slice(0, 7), plannedKm: cumulativeM / 1000,
      actualKm: start <= now ? actualM / 1000 : null });
  }
  const daysBehind = todayM >= plannedNowM ? 0 : Math.floor((now - firstReached) / day);
  return { series, actualKm: todayM / 1000, plannedKmToday: plannedNowM / 1000, daysBehind };
}
