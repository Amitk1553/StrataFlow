import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cookieName } from '@/lib/backend';
export default async function Home() {
  redirect((await cookies()).has(cookieName) ? '/workspace/packages' : '/login');
}
