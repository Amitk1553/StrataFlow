'use client';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { administer } from '@/app/actions';
import { roles } from '@/lib/navigation';
import { Button } from './ui/button';

function MemberFields({ users, selected = [] }) {
  return <fieldset><legend>Package members</legend><div className="member-list">{users.map(u =>
    <label key={u.id}><input type="checkbox" name="member" value={u.id} defaultChecked={selected.includes(u.id)}/> {u.email}</label>)}</div></fieldset>;
}
const memberIds = form => form.getAll('member').map(Number);

function Membership({ code, users, save, busy }) {
  const roster = useQuery({queryKey:['roster',code], retry:false, refetchOnWindowFocus:false,
    queryFn:async () => {
      const result = await administer('roster',code);
      if (!result.data) throw Error(result.message);
      return result.data;
    }});
  if (roster.isPending) return <p role="status">Loading members…</p>;
  if (roster.isError) return <p role="alert">{roster.error.message} <button onClick={() => roster.refetch()}>Retry</button></p>;
  return <form className="workflow-form" onSubmit={e => {e.preventDefault();save('members',code,{memberIds:memberIds(new FormData(e.currentTarget))});}}>
    <MemberFields users={users} selected={roster.data.map(u => u.id)}/><Button type="submit" disabled={busy}>Save members</Button></form>;
}

function Packages({ data, save, busy }) {
  const [code,setCode] = useState('');
  const selected = data.packages.some(p => p.code === code) ? code : '';
  async function create(e) {
    e.preventDefault();
    const el = e.currentTarget;
    const form = new FormData(el);
    const result = await save('createPackage',null,{code:form.get('code').trim(),memberIds:memberIds(form)});
    if (result) {el.reset();setCode(result.code);}
  }
  return <><form className="workflow-form" onSubmit={create}><h3>Create a 20 km package</h3><label>New package code
    <input className="field" name="code" required maxLength={64} pattern="[A-Za-z0-9_\-]+"/></label>
    <MemberFields users={data.users}/><Button type="submit" disabled={busy}>Create package</Button></form>
    <h3>Edit package membership</h3><label>Existing package<select value={selected} onChange={e => setCode(e.target.value)}>
      <option value="">Select package</option>{data.packages.map(p => <option key={p.id}>{p.code}</option>)}</select></label>
    {selected && <Membership key={selected} code={selected} users={data.users} save={save} busy={busy}/>}</>;
}

function AccountForm({ user, organisations, save, busy }) {
  const [role,setRole] = useState(user?.role ?? 'CONTRACTOR');
  async function submit(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const body = {email:form.get('email').trim(),role,organisationId:Number(form.get('org')) || null};
    const password = form.get('password');
    if (password) body.password = password;
    const el = e.currentTarget;
    if (await save(user ? 'editUser' : 'createUser',user?.id,body)) {
      el.elements.password.value = '';
      if (!user) {el.reset();setRole('CONTRACTOR');}
    }
  }
  return <form className="workflow-form" onSubmit={submit}><label>Email address<input type="email" required name="email" className="field" defaultValue={user?.email}/></label>
    <label>Account role<select value={role} onChange={e => setRole(e.target.value)}>{Object.entries(roles).map(([key,name]) => <option key={key} value={key}>{name}</option>)}</select></label>
    <label>Organisation<select name="org" required={role === 'CONTRACTOR'} defaultValue={user?.organisationId ?? ''}><option value="">None</option>
      {organisations.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
    <label>{user ? 'New password (optional)' : 'Password'}<input name="password" type="password" className="field" required={!user} autoComplete="new-password"/></label>
    <Button type="submit" disabled={busy}>{user ? 'Save account' : 'Create account'}</Button></form>;
}

function Accounts({ data, save, busy }) {
  const [id,setId] = useState(0);
  const user = data.users.find(u => u.id === id);
  return <><div className="table-scroll"><table><thead><tr><th>Email address</th><th>Role</th></tr></thead><tbody>
    {data.users.map(u => <tr key={u.id}><td>{u.email}</td><td>{roles[u.role]}</td></tr>)}</tbody></table></div>
    <h3>Manage account</h3><label>Account<select value={id} onChange={e => setId(Number(e.target.value))}>
      <option value={0}>New account</option>{data.users.map(u => <option key={u.id} value={u.id}>{u.email}</option>)}</select></label>
    <AccountForm key={id} {...{user,organisations:data.organisations,save,busy}}/></>;
}

function Layers({ layers, save, busy }) {
  const [order,setOrder] = useState(layers);
  function move(i,offset) {
    const next = [...order];
    [next[i],next[i+offset]] = [next[i+offset],next[i]];
    setOrder(next);
  }
  return <><p>Layers run from bottom to top. Embankment is first and BC is last.</p><ol className="layer-order">{order.map((l,i) =>
    <li key={l.id}><span>{i+1}. {l.name}</span>{i > 0 && i < order.length-1 && <>
      <button disabled={busy || i === 1} aria-label={'Move '+l.name+' earlier'} onClick={() => move(i,-1)}>Earlier</button>
      <button disabled={busy || i === order.length-2} aria-label={'Move '+l.name+' later'} onClick={() => move(i,1)}>Later</button></>}</li>)}</ol>
    <Button disabled={busy} onClick={() => save('order',null,{layerIds:order.map(l => l.id)})}>Save layer order</Button></>;
}

export function Administration({ data, refresh }) {
  const [tab,setTab] = useState('Users');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const client = useQueryClient();
  async function save(operation,target,body) {
    setBusy(true);setError('');setMessage('');
    try {
      const result = await administer(operation,target,body);
      if (!result.data) throw Error(result.message);
      if (operation === 'members' || operation === 'createPackage') {
        client.removeQueries({queryKey:['roster',target],type:'inactive'});
        await client.invalidateQueries({predicate:q => q.queryKey[2] === 'packages' || (q.queryKey[0] === 'roster' && q.queryKey[1] === target)});
      }
      await refresh();setMessage('Changes saved.');return result.data;
    } catch (err) {setError(err.message);} finally {setBusy(false);}
  }
  return <div className="dashboard admin"><section><div className="admin-tabs">{['Users','Packages','Layers'].map(name =>
    <button disabled={busy} key={name} aria-pressed={tab === name} onClick={() => {setTab(name);setError('');setMessage('');}}>{name}</button>)}</div>
    <h2>{tab}</h2>{error && <p role="alert" className="alert">{error}</p>}{message && <p role="status">{message}</p>}
    {tab === 'Users' && <Accounts {...{data,save,busy}}/>}
    {tab === 'Packages' && <Packages {...{data,save,busy}}/>}
    {tab === 'Layers' && <Layers layers={data.layers} {...{save,busy}}/>}</section></div>;
}
