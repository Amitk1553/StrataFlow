'use client';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { rfiRequest } from '@/app/actions';
import { Button } from './ui/button';
import { DraftForm, EngineerForm, stretch } from './rfi-forms';

const queued = ['SUBMITTED','SCHEDULED','INSPECTED'];
const label = value => value.toLowerCase().replaceAll('_',' ');
const feedback = {create:'Draft created.',edit:'Changes saved.',submit:'Submitted for inspection.',
  schedule:'Inspection scheduled.',inspect:'Inspection recorded.',decision:'Decision recorded.'};

function History({ data }) {
  return <details className="history"><summary>Revision and audit history</summary>
    {data.revisions.slice().reverse().map(rev => <article key={rev.id}><h3>{rev.displayNumber}</h3>
      <p>{label(rev.status)} · {rev.description}</p>
      <ul>{rev.segments.map(s => <li key={s.id}>{stretch(s)} · {label(s.state)}</li>)}</ul>
      {rev.decisionReason && <p>Decision reason · {rev.decisionReason}</p>}</article>)}
    <h3>Audit log</h3><ol>{data.events.map(e => <li key={e.id}><time>{new Date(e.createdAt).toLocaleString()}</time>
      {' · '+label(e.action)+' · '+e.entity+' #'+e.entityId+' · '+(e.actorId ? 'User '+e.actorId : 'System')}</li>)}</ol></details>;
}

function Problem({ error, reload }) {
  if (!error) return null;
  const info = error.details;
  return <div role="alert" className="alert">
    {error.status === 409 && <strong>Conflict (409) · </strong>}
    {info?.missingRanges ? <><strong>Lower layer · {info.layer}</strong>
      <ul>{info.missingRanges.map(r => <li key={r.startM}>Missing approval on {stretch(r)}</li>)}
        {info.curingRanges?.map(r => <li key={r.startM}>Curing on {stretch(r)} until {new Date(r.eligibleAt).toLocaleString()}</li>)}</ul></> : error.message}
    {error.code === 'REVISION_CONFLICT' && <p>Current status · {label(info.status)} (version {info.version})</p>}
    {reload && <button className="text-button" type="button" onClick={reload}>Reload current data</button>}
  </div>;
}

function RfiView({ user, code, selected, list, base }) {
  const router = useRouter();
  const contractor = user.role === 'CONTRACTOR';
  const creating = selected === 'new' && contractor;
  const id = Number(selected);
  const [editing,setEditing] = useState(false);
  const [busy,setBusy] = useState(false);
  const locked = useRef(false);
  const [error,setError] = useState(null);
  const [notice,setNotice] = useState('');
  const query = useQuery({ queryKey:['rfi-view',user.id,code,selected], retry:false, refetchOnWindowFocus:false,
    queryFn: async () => {
      const result = await rfiRequest(code, creating ? 'layers' : 'history', id);
      if (!result.data) throw Object.assign(new Error(result.message), result);
      return result.data;
    } });
  useEffect(() => { if (query.error?.status === 401) router.replace('/login'); },[query.error,router]);
  const revision = query.data?.revisions?.at(-1);
  async function run(operation, body) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true); setNotice(''); setError(null);
    try {
      const result = await rfiRequest(code,operation,id,revision?.revisionNo,
        revision ? {...body,expectedVersion:revision.version} : body);
      if (!result.data) {
        if (result.status === 401) router.replace('/login');
        setError(result); return;
      }
      setEditing(false);
      if (creating) router.replace(base+'&rfi='+result.data.id);
      else { await query.refetch(); setNotice(feedback[operation]); }
      await list.refetch();
    } catch { setError({message:'Connection interrupted. Reload current data to check the result before trying again.'}); }
    finally { locked.current = false; setBusy(false); }
  }
  return <div className="rfi-view"><Link className="text-button" href={base}>← Back to requests</Link>
    {query.isPending ? <p role="status">Loading…</p> : query.isError ? <Problem error={query.error} reload={() => query.refetch()}/> :
    <><header><h2>{creating ? 'New inspection request' : revision.displayNumber}</h2>
      {revision && <span className="status-tag">{label(revision.status)}</span>}</header>
      {notice && <p role="status" className="notice">{notice}</p>}
      {revision && <div className="revision-summary"><p>{revision.description}</p>
        <ul>{revision.requestedRanges.map(r => <li key={r.startM}>{stretch(r)}</li>)}</ul>
        {revision.revisionNo > 0 && query.data.revisions.at(-2)?.decisionReason && <p>Previous decision · {query.data.revisions.at(-2).decisionReason}</p>}
      </div>}
      <fieldset disabled={busy} className="workflow-actions">
        {creating || editing ? <><DraftForm revision={revision} layers={creating ? query.data : []} run={run} report={setError}/>
          {editing && <button className="text-button" onClick={() => { setEditing(false); setError(null); }}>Cancel edit</button>}</> :
          contractor && revision.status === 'DRAFT' ? <div className="action-row">
            <Button onClick={() => run('submit',{})}>{revision.revisionNo ? 'Resubmit revision' : 'Submit for inspection'}</Button>
            <button className="text-button" onClick={() => {setEditing(true);setNotice('');setError(null);}}>Edit draft</button></div> :
          !contractor && <EngineerForm key={revision.id+'-'+revision.version} revision={revision} run={run} report={setError}/>}
      </fieldset>
      <Problem error={error} reload={error && (error.code === 'REVISION_CONFLICT' || !error.status && !creating && !(error instanceof Error)) ?
        async () => {setEditing(false);setError(null);await query.refetch();} : undefined}/>
      {revision && <History data={query.data}/>}</>}
  </div>;
}

export function RfiWorkspace({ user, code, list }) {
  const selected = useSearchParams().get('rfi');
  const [all,setAll] = useState(false);
  const engineer = user.role === 'ENGINEER';
  const base = '?package='+encodeURIComponent(code);
  if (selected) return <RfiView key={selected} {...{user,code,selected,list,base}}/>;
  const rows = (list.data ?? []).filter(r => !engineer || all || queued.includes(r.revisions[0]?.status));
  return <><div className="rfi-tools">{engineer ?
    <label>View<select value={all?'all':'queue'} onChange={e => setAll(e.target.value === 'all')}>
      <option value="queue">Inspection queue</option><option value="all">All RFIs and history</option></select></label> :
    <Link className="button" href={base+'&rfi=new'}>Create RFI</Link>}</div>
    {list.isPending ? <p className="state" role="status">Loading…</p> :
      list.isError ? <Problem error={list.error} reload={() => list.refetch()}/> :
      rows.length ? <table className="rfi-table"><thead><tr><th>RFI number</th><th>Status</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.id}><td><Link className="text-button" href={base+'&rfi='+r.id}>{r.revisions[0].displayNumber}</Link></td>
          <td><span className="status-tag">{label(r.revisions[0].status)}</span></td></tr>)}</tbody></table> :
      <p className="state">{engineer && !all ? 'No requests are awaiting inspection in this package.' : 'No records to display.'}</p>}</>;
}
