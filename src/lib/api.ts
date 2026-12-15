const TOKEN_STORAGE_KEY = 'genv_auth_token_v1';
const FOUNDERS_TOKEN_STORAGE_KEY = 'genv_founders_token_v1';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage restrictions
  }
}

export function getStoredFoundersToken(): string | null {
  try {
    return localStorage.getItem(FOUNDERS_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredFoundersToken(token: string | null) {
  try {
    if (token) {
      localStorage.setItem(FOUNDERS_TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(FOUNDERS_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage restrictions
  }
}

export async function apiFetch<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(endpoint.startsWith('/api') ? endpoint : `/api${endpoint}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const errObj: any = new Error(data?.error || `Request failed (${res.status}). Please try again.`);
    errObj.status = res.status;
    if (Array.isArray(data?.missingSections)) {
      errObj.missingSections = data.missingSections;
    }
    throw errObj;
  }

  if (data && typeof data.token === 'string' && data.token.length > 20) {
    setStoredToken(data.token);
  }

  return data as T;
}

export async function foundersApiFetch<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredFoundersToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) {
    headers['X-Founders-Token'] = token;
  }

  const res = await fetch(endpoint.startsWith('/api') ? endpoint : `/api${endpoint}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status}).`);
  }

  if (data && typeof data.token === 'string' && data.token.length > 20) {
    setStoredFoundersToken(data.token);
  }

  return data as T;
}
