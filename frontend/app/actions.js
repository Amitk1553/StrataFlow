'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { apiRequest, cookieName } from '@/lib/backend';
import { navigation } from '@/lib/navigation';

export async function signUp(previousState, form) {
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  const result = await apiRequest('/auth/register', { authenticated: false, body: { email, password } });
  if (!result.data) return { message: result.message, email };
  redirect('/login?registered=1');
}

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
  if (section === 'users') return readGroup('/admin/', ['users','packages','layers','organisations']);
  if (section === 'packages') return apiRequest('/packages');
  if (typeof code !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(code)) return { status: 400, message: 'Select a package.' };
  const base = '/packages/' + code + '/';
  if (section === 'progress') return readGroup(base, ['progress','strip','planned-actual','stuck','rfis']);
  return apiRequest(base + 'rfis');
}

async function readGroup(base, names) {
  const results = await Promise.all(names.map(name => apiRequest(base + name)));
  const failure = results.find(result => !result.data);
  return failure ?? {status:200, data:Object.fromEntries(names.map((name,i) => [name,results[i].data]))};
}

export async function uploadPlan(code, csv) {
  if (typeof code !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(code) || typeof csv !== 'string' || Buffer.byteLength(csv) > 1048576)
    return {status:400, message:'Select a package and a CSV up to 1 MiB.'};
  return apiRequest('/packages/'+code+'/plans', {method:'PUT',csv:true,body:csv});
}

export async function administer(operation, target, body) {
  if (operation === 'createUser') return apiRequest('/admin/users',{method:'POST',body});
  if (operation === 'editUser' && Number.isSafeInteger(target) && target > 0) return apiRequest('/admin/users/'+target,{method:'PATCH',body});
  if (operation === 'createPackage') return apiRequest('/admin/packages',{method:'POST',body});
  if (operation === 'order') return apiRequest('/admin/layers/order',{method:'PUT',body});
  if (typeof target === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(target)) {
    if (operation === 'roster') return apiRequest('/packages/'+target+'/members');
    if (operation === 'members') return apiRequest('/admin/packages/'+target+'/members',{method:'PUT',body});
  }
  return {status:400,message:'Invalid administration request.'};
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
