'use client';
import { useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { uploadPlan } from '@/app/actions';
import { Button } from './ui/button';
import { chainage, stretch } from './rfi-forms';

const states = { APPROVED:['Approved','#278053'], UNDER_INSPECTION:['Under inspection','#e5a72a'],
  REJECTED:['Rejected','#bc4948'], NOT_STARTED:['Not started','#dce2e8'] };

function Strip({ layers, rfis }) {
  const [selected,select] = useState(null);
  const length = layers[0].pieces.at(-1).endM;
  const x = m => 110 + 650 * m / length;
  return <section><h2>Road strip</h2>
    <div className="strip-scroll"><svg viewBox={'0 0 800 '+(40+layers.length*36)} aria-label="Package chainage by road layer">
      {[0,1,2,3,4].map(i => <text key={i} x={x(length*i/4)} y="19" textAnchor="middle">{chainage(length*i/4)}</text>)}
      {layers.map(({layer,pieces},i) => <g key={layer} transform={'translate(0,'+(33+i*36)+')'}>
        <text y="16">{layer}</text>{pieces.map(p => {
          const title = layer+' '+stretch(p)+' · '+states[p.status][0];
          const choose = () => select({layer,...p});
          return <rect role="button" key={p.startM} tabIndex={0} aria-label={title} x={x(p.startM)} y="0"
            width={x(p.endM)-x(p.startM)} height="23" fill={states[p.status][1]} onClick={choose}
            onKeyDown={e => { if (['Enter',' '].includes(e.key)) { e.preventDefault();choose(); } }}>
            <title>{title}</title></rect>;
        })}</g>)}</svg></div>
    <div className="strip-key">{Object.values(states).map(([name,color]) => <span key={name}><i style={{background:color}}/>{name}</span>)}</div>
    <div className="strip-detail" aria-live="polite">{selected ? <><h3>{selected.layer} · {stretch(selected)}</h3>
      <p>{states[selected.status][0]}</p>{selected.rfiIds.length ? <ul>{selected.rfiIds.map(id =>
        <li key={id}>{rfis.find(r => r.id === id)?.number ?? 'RFI #'+id}</li>)}</ul> : <p>No RFIs on this stretch.</p>}</> :
      <p>Select a stretch to see its RFIs.</p>}</div></section>;
}

function Plans({ rows, progress }) {
  const [id,setId] = useState(rows[0].layerId);
  const active = rows.find(r => r.layerId === id) ?? rows[0];
  return <section><h2>Planned against actual</h2>
    <div className="table-scroll"><table><thead><tr><th>Layer</th><th>Approved</th><th>Planned today</th><th>Days behind</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.layerId}><td>{row.layer}</td><td>{progress.find(p => p.layerId === row.layerId).kmDone.toFixed(3)} km</td>
        <td>{row.plannedKmToday.toFixed(3)} km</td><td>{row.daysBehind}</td></tr>)}</tbody></table></div>
    <label className="chart-layer">Chart layer<select value={active.layerId} onChange={e => setId(Number(e.target.value))}>
      {rows.map(r => <option key={r.layerId} value={r.layerId}>{r.layer}</option>)}</select></label>
    <h3>Cumulative kilometres · {active.layer}</h3>
    <ResponsiveContainer width="100%" height={270}><LineChart data={active.series} margin={{top:16,right:22,left:0,bottom:0}}>
      <CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="month" minTickGap={24}/><YAxis width={48} unit=" km"/>
      <Tooltip/><Legend/><Line dataKey="plannedKm" name="Planned" stroke="#925214" strokeDasharray="6 3" strokeWidth={2} isAnimationActive={false}/>
      <Line dataKey="actualKm" name="Actual" stroke="#236649" strokeWidth={3} isAnimationActive={false}/></LineChart></ResponsiveContainer>
    <details><summary>Monthly chart values</summary><div className="table-scroll"><table><thead><tr><th>Month</th><th>Planned km</th><th>Actual km</th></tr></thead>
      <tbody>{active.series.map(p => <tr key={p.month}><td>{p.month}</td><td>{p.plannedKm}</td><td>{p.actualKm ?? '—'}</td></tr>)}</tbody></table></div></details></section>;
}

function PlanUpload({ code, refresh }) {
  const [message,setMessage] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const file = form.elements.csv.files[0];
    setError('');setMessage('');setBusy(true);
    try {
      if (file.size > 1048576) throw Error('Choose a CSV up to 1 MiB.');
      const result = await uploadPlan(code,await file.text());
      if (!result.data) throw Error(result.message);
      await refresh();
      setMessage('Saved '+result.data.rows+' plan rows for '+result.data.months.join(', ')+'.');
      form.reset();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <section><h2>Upload monthly plan</h2><p>Use the header <code>month,layer,km</code>. Uploading replaces the entire plan for each included month.</p>
    <form onSubmit={submit} className="action-row"><label>Plan CSV<input required type="file" name="csv" accept=".csv,text/csv"/></label>
      <Button type="submit" disabled={busy}>Upload plan</Button></form>
    {error && <p role="alert" className="alert">{error}</p>}{message && <p role="status">{message}</p>}</section>;
}

export function Dashboard({ data, code, role, refresh }) {
  return <div className="dashboard"><Strip layers={data.strip} rfis={data.rfis}/><Plans rows={data['planned-actual']} progress={data.progress}/>
    <section><h2>Stuck stretches</h2><h3>Waiting for the next layer over 30 days</h3>
      {data.stuck.stretches.length ? <ul>{data.stuck.stretches.map(r => <li key={r.layerId+'-'+r.startM}>{r.layer} → {r.nextLayer} · {stretch(r)}</li>)}</ul> :
        <p>No stuck stretches.</p>}<h3>Awaiting inspection over 48 hours</h3>
      {data.stuck.waiting.length ? <ul>{data.stuck.waiting.map(r => <li key={r.rfiId+'-'+r.revisionNo}>{r.number}{r.revisionNo ? '/R'+r.revisionNo : ''} · submitted {new Date(r.submittedAt).toLocaleString()}</li>)}</ul> :
        <p>No overdue inspections.</p>}</section>
    {role === 'PROJECT_MANAGER' && <PlanUpload code={code} refresh={refresh}/>}</div>;
}
