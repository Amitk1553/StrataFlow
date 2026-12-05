'use client';
import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowUpRight, Blocks, ClipboardList, FolderOpen, Gauge, LogOut, Map, Users } from 'lucide-react';
import { Brand } from './brand';
import { Button } from './ui/button';
import { navigation, roles } from '@/lib/navigation';
import { readWorkspace, signOut } from '@/app/actions';

const icons = { packages: FolderOpen, rfis: ClipboardList, inspections: ClipboardList, progress: Gauge, users: Users };
const descriptions = { packages: 'Road packages assigned to your account.', rfis: 'Inspection requests from your organisation.',
  inspections: 'Submitted, scheduled and inspected requests in your package.', progress: 'Approved road length by construction layer.',
  users: 'Project accounts and their assigned roles.' };

function useResource(user, section, code, enabled = true) {
  const router = useRouter();
  const query = useQuery({ queryKey: [user.id, user.role, section, code ?? ''], enabled,
    queryFn: async () => {
      const result = await readWorkspace(section, code);
      if (!result.data) throw Object.assign(new Error(result.message), { status: result.status });
      return result.data;
    }, retry: false });
  useEffect(() => { if (query.error?.status === 401) router.replace('/login'); }, [query.error, router]);
  return query;
}

function DataState({ query, empty, children }) {
  if (query.isPending) return <div className="state" role="status"><span className="spinner"/>Loading…</div>;
  if (query.isError) return <div className="state"><p role="alert">{query.error.message}</p><Button onClick={() => query.refetch()}>Try again</Button></div>;
  if (!query.data.length) return <div className="state"><FolderOpen size={25}/><p>{empty}</p></div>;
  return children;
}

function DataTable({ headers, rows, empty }) {
  if (!rows.length) return <div className="state"><ClipboardList size={25}/><p>{empty}</p></div>;
  return <div className="table-scroll"><table><thead><tr>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.map(({id,cells}) => <tr key={id}>{cells.map((cell,i) => <td key={headers[i]}>{cell}</td>)}</tr>)}</tbody></table></div>;
}

function Records({ user, section, code }) {
  const query = useResource(user, section, code);
  let headers, rows = [];
  if (section === 'users') {
    headers = ['Email address','Role'];
    rows = (query.data ?? []).map(row => ({id:row.id,cells:[row.email,roles[row.role]]}));
  } else if (section === 'progress') {
    headers = ['Layer','Approved length'];
    rows = (query.data ?? []).map(row => ({id:row.layerId,cells:[row.layer,row.kmDone.toFixed(3)+' km']}));
  } else {
    headers = ['RFI number','Status'];
    for (const rfi of query.data ?? []) {
      const rev = rfi.revisions[0];
      if (section === 'inspections' && !['SUBMITTED','SCHEDULED','INSPECTED'].includes(rev.status)) continue;
      rows.push({id:rfi.id,cells:[rev.displayNumber,<span className="status-tag" key="status">{rev.status.toLowerCase().replaceAll('_',' ')}</span>]});
    }
  }
  const empty = section === 'inspections' ? 'No requests are awaiting inspection in this package.' : 'No records to display.';
  return <DataState query={query} empty={empty}><DataTable headers={headers} rows={rows} empty={empty}/></DataState>;
}

function Shell({ user, section }) {
  const items = navigation(user.role);
  const packages = useResource(user,'packages',undefined,section !== 'users');
  const router = useRouter();
  const search = useSearchParams();
  const desired = search.get('package');
  const selected = packages.data?.find(p => p.code === desired)?.code ?? packages.data?.[0]?.code;
  const current = items.find(item => item.key === section);
  const destination = items[1].key;
  return <div className="workspace">
    <aside className="sidebar"><Brand/><div className="nav-label">Workspace</div><nav aria-label="Workspace">
      {items.map(({key,title}) => { const Icon = icons[key]; return <Link prefetch={false} key={key} href={'/workspace/'+key} aria-current={section===key?'page':undefined}>
        <Icon size={18}/>{title}</Link>; })}
    </nav><div className="account"><span className="role">{roles[user.role]}</span><p>{user.email}</p>
      <form action={signOut}><button><LogOut size={16}/>Sign out</button></form></div></aside>
    <main className="content"><div className="context"><Map size={16}/> Road inspection workspace</div>
      <div className="content-title"><h1>{current.title}</h1><p className="lead">{descriptions[section]}</p></div>
      {section === 'users' ? <div className="panel"><Records user={user} section={section}/></div> :
        <div className="panel"><DataState query={packages} empty="No packages assigned. Contact your project administrator for access.">
          {section === 'packages' ? <div className="package-list">{packages.data?.map(pkg => <div className="package" key={pkg.id}>
            <span className="pkg-symbol"><Blocks size={22}/></span><div><h2>{pkg.code}</h2><p>{pkg.lengthM/1000} km · Road package</p></div>
            {destination !== 'users' && <Link href={'/workspace/'+destination+'?package='+encodeURIComponent(pkg.code)} aria-label={'Open '+pkg.code}><ArrowUpRight size={20}/></Link>}
          </div>)}</div> : selected && <><div className="selector"><label htmlFor="package">Package</label>
            <select id="package" value={selected} onChange={event => router.replace('?package='+encodeURIComponent(event.target.value))}>
              {packages.data?.map(pkg => <option key={pkg.id}>{pkg.code}</option>)}</select></div>
            <Records user={user} section={section} code={selected}/></>}
        </DataState></div>}
    </main></div>;
}

export function Workspace(props) {
  const [client] = useState(() => new QueryClient());
  return <QueryClientProvider client={client}><Shell {...props}/></QueryClientProvider>;
}
