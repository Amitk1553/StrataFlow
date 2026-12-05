'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { apiRequest, cookieName } from '@/lib/backend';
import { navigation } from '@/lib/navigation';

export async function signIn(previousState, form) {
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  const result = await apiRequest('/auth/login', { authenticated: false, body: { email, password } });
  if (!result.data) return { message: result.message, email };
  (await cookies()).set(cookieName, result.data.token, { httpOnly: true, sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true', path: '/', maxAge: 3600 });
  redirect('/workspace/packages');
}

export async function signOut() {
  (await cookies()).delete(cookieName);
  redirect('/login');
}

export async function readWorkspace(section, code) {
  const account = await apiRequest('/auth/me');
  if (!account.data) return account;
  if (!navigation(account.data.role).some(item => item.key === section)) {
    return { status: 403, message: 'Your role cannot open this section.' };
  }
  if (section === 'users') return apiRequest('/admin/users');
  if (section === 'packages') return apiRequest('/packages');
  if (typeof code !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(code)) return { status: 400, message: 'Select a package.' };
  const resource = section === 'progress' ? 'progress' : 'rfis';
  return apiRequest('/packages/' + encodeURIComponent(code) + '/' + resource);
}
