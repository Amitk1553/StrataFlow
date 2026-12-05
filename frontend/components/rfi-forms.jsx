'use client';
import { useState } from 'react';
import { Button } from './ui/button';

export function chainage(m) {
  return Math.floor(m / 1000) + '+' + String(m % 1000).padStart(3, '0');
}
export function stretch(range) {
  return chainage(range.startM) + ' to ' + chainage(range.endM);
}
function metres(value) {
  if (!/^(0|[1-9]\d?)\+\d{3}$/.test(value)) throw Error('Enter chainage in km+mmm format, for example 10+500.');
  const [km, m] = value.split('+').map(Number);
  if (km * 1000 + m > 20000) throw Error('Chainage must be between 0+000 and 20+000.');
  return km * 1000 + m;
}
function readRanges(form) {
  const ends = form.getAll('end');
  return form.getAll('start').map((start, i) => {
    const range = { startM: metres(start.trim()), endM: metres(ends[i].trim()) };
    if (range.startM >= range.endM) throw Error('Each start chainage must be before its end.');
    return range;
  });
}

function RangeEditor({ initial = [{}], title }) {
  const [rows, setRows] = useState(() => initial.map((r, id) => ({ ...r, id })));
  const [next, setNext] = useState(initial.length);
  return <fieldset><legend>{title}</legend>
    {rows.map(row => <div className="range-row" key={row.id}>
      {['start','end'].map(side => <label key={side}>{side === 'start' ? 'Start chainage' : 'End chainage'}
        <input name={side} required className="field" placeholder="10+500" defaultValue={row[side+'M'] == null ? '' : chainage(row[side+'M'])}/></label>)}
      {rows.length > 1 && <button type="button" className="text-button" onClick={() => setRows(rows.filter(r => r.id !== row.id))}>Remove</button>}
    </div>)}
    <button type="button" className="text-button" onClick={() => { setRows([...rows,{id:next}]); setNext(next+1); }}>+ Add stretch</button>
  </fieldset>;
}

export function DraftForm({ revision, layers, run, report }) {
  function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const body = { description: form.get('description'), requestedRanges: readRanges(form) };
      if (!revision) body.layerId = Number(form.get('layer'));
      run(revision ? 'edit' : 'create', body);
    } catch (error) { report(error); }
  }
  return <form onSubmit={save} className="workflow-form">
    {!revision && <label>Layer<select required name="layer" defaultValue=""><option value="" disabled>Select layer</option>
      {layers.map(l => <option value={l.id} key={l.id}>{l.name}</option>)}</select></label>}
    <label>Description<textarea name="description" required className="field" defaultValue={revision?.description}/></label>
    <RangeEditor title="Requested stretches" initial={revision?.requestedRanges}/>
    <Button type="submit">{revision ? 'Save changes' : 'Save draft'}</Button>
  </form>;
}

export function EngineerForm({ revision, run, report }) {
  const [decision, setDecision] = useState('full');
  function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      if (revision.status === 'SUBMITTED') {
        const time = form.get('schedule');
        return run('schedule', time ? {scheduledAt:new Date(time).toISOString()} : {});
      }
      let approvedRanges = revision.requestedRanges;
      if (decision === 'reject') approvedRanges = [];
      if (decision === 'partial') {
        approvedRanges = readRanges(form);
        const length = ranges => ranges.reduce((sum,r) => sum+r.endM-r.startM,0);
        if (length(approvedRanges) >= length(revision.requestedRanges)) throw Error('Partial approval must leave some of the requested length rejected.');
      }
      run('decision', { approvedRanges, reason:form.get('reason') || '' });
    } catch (error) { report(error); }
  }
  if (revision.status === 'SCHEDULED') return <div><p>Scheduled for {new Date(revision.scheduledAt).toLocaleString()}</p>
    <Button onClick={() => run('inspect',{})}>Mark inspected</Button></div>;
  if (revision.status === 'SUBMITTED') return <form onSubmit={save} className="workflow-form">
    <label>Inspection time<input name="schedule" type="datetime-local" className="field"/></label>
    <small>Leave blank to schedule for now. Times use your local time zone.</small><Button type="submit">Schedule inspection</Button></form>;
  if (revision.status !== 'INSPECTED') return null;
  return <form onSubmit={save} className="workflow-form"><label>Decision<select value={decision} onChange={e => setDecision(e.target.value)}>
    <option value="full">Approve in full</option><option value="partial">Partially approve</option><option value="reject">Reject</option></select></label>
    {decision === 'partial' && <RangeEditor title="Approved stretches"/>}
    {decision !== 'full' && <label>Reason for rejection<textarea name="reason" className="field" required/></label>}
    <Button type="submit">Record decision</Button></form>;
}
