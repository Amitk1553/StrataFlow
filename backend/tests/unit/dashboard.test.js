import { expect, it } from 'vitest';
import { plannedActual, stripPieces, stuckRanges } from '../../src/domain/dashboard.js';

const segment = (startM, endM, state, rfiId, date) => ({ startM, endM, state, rfiId, approvedAt: new Date(date ?? '2024-02-01Z') });
const plan = (month, plannedKm) => ({ month: new Date(month + '-01T00:00:00Z'), plannedKm });

it('partitions all boundaries, applies precedence and lists the covering RFI ids', () => {
  const pieces = stripPieces(20, [segment(2,14,'REJECTED',1),segment(10,16,'PENDING',2),
    segment(12,15,'APPROVED',3),segment(0,5,'DRAFT',4)]);
  expect(pieces.map(p => [p.startM,p.endM,p.status,p.rfiIds])).toEqual([
    [0,2,'NOT_STARTED',[]],[2,10,'REJECTED',[1]],[10,12,'UNDER_INSPECTION',[1,2]],
    [12,14,'APPROVED',[1,2,3]],[14,15,'APPROVED',[2,3]],[15,16,'UNDER_INSPECTION',[2]],[16,20,'NOT_STARTED',[]]
  ]);
});

it('subtracts next-layer active work and applies a strict 30-day cutoff', () => {
  const lower = [segment(0,100,'APPROVED',1)];
  const next = [segment(20,40,'APPROVED',2),segment(70,80,'PENDING',3),segment(0,10,'REJECTED',4)];
  expect(stuckRanges(lower,next,new Date('2024-03-02T00:00:00Z'))).toEqual([]);
  expect(stuckRanges(lower,next,new Date('2024-03-02T00:00:00.001Z'))).toEqual([
    {startM:0,endM:20},{startM:40,endM:70},{startM:80,endM:100}
  ]);
});

it('interpolates leap February, counts approvals by date and includes empty months and future targets', () => {
  const plans = [plan('2024-02',2.9),plan('2024-04',1)];
  const work = [segment(0,1000,'APPROVED',1),segment(500,1500,'APPROVED',2,'2024-02-20Z')];
  const result = plannedActual(plans,work,new Date('2024-02-16T00:00:00Z'));
  expect(result.daysBehind).toBe(5);
  expect(result.plannedKmToday).toBeCloseTo(1.5);
  expect(result.series).toEqual([{month:'2024-02',plannedKm:2.9,actualKm:1},
    {month:'2024-03',plannedKm:2.9,actualKm:null},{month:'2024-04',plannedKm:3.9,actualKm:null}]);
  expect(plannedActual(plans,work,new Date('2024-03-10Z')).actualKm).toBe(1.5);
  expect(plannedActual(plans,work,new Date('2024-02-04Z')).daysBehind).toBe(0);
  expect(plannedActual(plans,[],new Date('2024-02-16Z')).daysBehind).toBe(15);
  expect(plannedActual([],[],new Date('2024-02-16Z')).daysBehind).toBe(0);
});
