import { User, Category, UseCase, DashboardStats } from "./types";

// API helper with JWT authentication
// Configure this to point to your FastAPI backend
const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:8000/api');

export function getApiBase(): string {
  if (!API_BASE) {
    throw new Error('NEXT_PUBLIC_API_URL must be configured in production.');
  }
  return API_BASE;
}

function parseJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '='));
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function isTokenExpired(token: string): boolean {
  const payload = parseJwtPayload(token);
  if (!payload || typeof payload.exp !== 'number') return false;
  return Date.now() >= payload.exp * 1000;
}

export function clearAuthSession() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  window.dispatchEvent(new Event('auth:logout'));
}

function getValidStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  const token = localStorage.getItem('token');
  if (!token) return null;
  if (isTokenExpired(token)) {
    clearAuthSession();
    return null;
  }
  return token;
}

export async function apiFetch<T>(
  path: string,
  opts: RequestInit = {}
): Promise<T> {
  const token = getValidStoredToken();
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...(opts.headers || {}),
  };

  if (token) {
    (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${getApiBase()}${path}`, {
    ...opts,
    headers,
  });

  if (!res.ok) {
    if (res.status === 401) {
      clearAuthSession();
    }
    const error = await res.text();
    const err = new Error(error || `HTTP ${res.status}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return res.json();
}

export async function apiUpload<T>(
  path: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('file', file);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${getApiBase()}${path}`);

    const token = getValidStoredToken();
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          resolve(xhr.responseText as T);
        }
      } else {
        if (xhr.status === 401) {
          clearAuthSession();
        }
        reject(new Error(xhr.responseText || `Upload failed: ${xhr.status}`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error'));
    xhr.send(formData);
  });
}

// Auth helpers
export function setToken(token: string) {
  localStorage.setItem('token', token);
}

export function getToken(): string | null {
  return getValidStoredToken();
}

export function removeToken() {
  clearAuthSession();
}

export function isAuthenticated(): boolean {
  return !!getToken();
}

// API endpoints
export const apiEndpoints = {
  login: '/auth/login',
  dashboard: '/dashboard/stats',
  users: '/users',
  userById: (id: number) => `/users/${id}`,
  uploadUsers: '/users/upload',
  categories: '/categories',
  categoryById: (id: number) => `/categories/${id}`,
  useCases: '/use-cases',
  useCaseById: (id: number) => `/use-cases/${id}`,
};

export interface UsersResponse {
  total: number;
  items: User[];
}
