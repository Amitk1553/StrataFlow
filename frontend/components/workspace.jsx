'use client';
import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowUpRight, Blocks, ClipboardList, FolderOpen, Gauge, LogOut, Map, Users } from 'lucide-react';
import { Brand } from './brand';
import { RfiWorkspace } from './rfi-workspace';
import { Dashboard } from './dashboard';
import { Administration } from './administration';
import { Button } from './ui/button';
import { navigation, roles } from '@/lib/navigation';
import { readWorkspace, signOut } from '@/app/actions';

const icons = { packages: FolderOpen, rfis: ClipboardList, inspections: ClipboardList, progress: Gauge, users: Users };
const descriptions = { packages: 'Road packages assigned to your account.', rfis: 'Inspection requests from your organisation.',
  inspections: 'Submitted, scheduled and inspected requests in your package.', progress: 'Approved road length by construction layer.',
  users: 'Manage project accounts, package membership and road layer order.' };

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
  if (Array.isArray(query.data) && !query.data.length) return <div className="state"><FolderOpen size={25}/><p>{empty}</p></div>;
  return children;
}

function Records({ user, section, code }) {
  const query = useResource(user, section, code);
  if (section === 'users') return <DataState query={query}><Administration data={query.data} refresh={query.refetch}/></DataState>;
  if (section === 'progress') return <DataState query={query}><Dashboard data={query.data} code={code} role={user.role} refresh={query.refetch}/></DataState>;
  return <RfiWorkspace user={user} code={code} list={query}/>;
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
            <Records key={selected} user={user} section={section} code={selected}/></>}
        </DataState></div>}
    </main></div>;
}

export function Workspace(props) {
  const [client] = useState(() => new QueryClient());
  return <QueryClientProvider client={client}><Shell {...props}/></QueryClientProvider>;
}
