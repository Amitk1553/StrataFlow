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

export async function rfiRequest(code, operation, id, revision, body) {
  const invalid = { status: 400, message: 'Invalid RFI request.' };
  if (typeof code !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(code)) return invalid;
  const base = '/packages/' + code;
  if (operation === 'layers') return apiRequest(base + '/layers');
  if (operation === 'create') return apiRequest(base + '/rfis', { body, method: 'POST' });
  if (!Number.isSafeInteger(id) || id < 1) return invalid;
  const path = base + '/rfis/' + id;
  if (operation === 'history') return apiRequest(path + '/history');
  if (!Number.isSafeInteger(revision) || revision < 0) return invalid;
  const target = path + '/revisions/' + revision;
  if (operation === 'edit') return apiRequest(target, { body, method: 'PATCH' });
  if (!['submit','schedule','inspect','decision'].includes(operation)) return invalid;
  return apiRequest(target + '/' + operation, { body, method: 'POST' });
}
