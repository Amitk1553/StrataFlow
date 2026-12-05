import 'server-only';
import { cookies } from 'next/headers';

export const cookieName = 'strataflow_session';

export async function apiRequest(path, { body, method = body ? 'POST' : 'GET', authenticated = true, csv = false } = {}) {
  const headers = { Accept: 'application/json' };
  if (authenticated) {
    const token = (await cookies()).get(cookieName)?.value;
    if (!token) return { status: 401, message: 'Please sign in to continue.' };
    headers.Authorization = 'Bearer ' + token;
  }
  if (body !== undefined) headers['Content-Type'] = csv ? 'text/csv' : 'application/json';
  try {
    const base = process.env.BACKEND_API_URL || 'http://127.0.0.1:3000/api/v1';
    const response = await fetch(base + path, { method, headers,
      body: csv ? body : JSON.stringify(body), cache: 'no-store', redirect: 'error',
      signal: AbortSignal.timeout(10000) });
    const payload = await response.json();
    if (response.ok && payload.success) return { status: response.status, data: payload.data };
    return { status: response.status, message: payload.error?.message || 'The request failed.',
      code: payload.error?.code, details: payload.error?.details };
  } catch {
    return { status: 503, message: 'The inspection service is unavailable. Please try again.' };
  }
}
