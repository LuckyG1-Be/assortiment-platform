const base = import.meta.env.VITE_API_BASE_URL || '/api';

export async function api(path: string, opts: RequestInit = {}) {
  const res = await fetch(base + path, {
    ...opts,
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      ...(opts.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data?.error || 'Request failed'), { status: res.status, data });
  return data;
}
