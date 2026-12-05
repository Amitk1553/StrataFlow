import { redirect } from 'next/navigation';
import { apiRequest } from '@/lib/backend';
import { navigation } from '@/lib/navigation';
import { Workspace } from '@/components/workspace';
import { ConnectionError } from '@/components/connection-error';

export default async function WorkspacePage({ params }) {
  const { section } = await params;
  const account = await apiRequest('/auth/me');
  if (account.status === 401) redirect('/login');
  if (!account.data) return <ConnectionError message={account.message}/>;
  if (!navigation(account.data.role).some(item => item.key === section)) redirect('/workspace/packages');
  return <Workspace key={account.data.id} user={account.data} section={section}/>;
}
