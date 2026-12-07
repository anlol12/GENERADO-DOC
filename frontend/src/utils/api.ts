export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';
export function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = localStorage.getItem('token');
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}
export function rawApiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${API_URL}${path}`, init);
}

export const SESSION_EXPIRED_MESSAGE = 'Tu sesión ha vencido por seguridad. Inicia sesión nuevamente.';

export async function sessionFetch(input: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, init);
  if (response.status === 401) {
    localStorage.removeItem('token');
    localStorage.removeItem('usuario');
    window.location.replace('/login?expired=1');
    throw new Error(SESSION_EXPIRED_MESSAGE);
  }
  if (response.status === 403) {
    const detail = await response.clone().json().then((body: { detail?: string }) => body.detail).catch(() => undefined);
    if (detail === 'Tu contraseña ha vencido. Debes actualizarla para continuar.') {
      localStorage.removeItem('token');
      localStorage.removeItem('usuario');
      window.location.replace('/login');
    }
  }
  return response;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = localStorage.getItem('token');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const response = await sessionFetch(`${API_URL}${path}`, { ...init, headers, ...(init.method ? {} : { cache: 'no-store' }) });
  if (!response.ok) {
    const error = await response.json().catch(() => ({})) as { detail?: string };
    throw new Error(error.detail || 'Ocurrió un error al comunicarse con el servidor');
  }
  return response.json() as Promise<T>;
}

export async function apiFetchBlob(path: string, init: RequestInit = {}): Promise<Blob> {
  const headers = new Headers(init.headers);
  const token = localStorage.getItem('token');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await sessionFetch(`${API_URL}${path}`, { ...init, headers, ...(init.method ? {} : { cache: 'no-store' }) });
  if (!response.ok) {
    const error = await response.json().catch(() => ({})) as { detail?: string };
    throw new Error(error.detail || 'Ocurrió un error al descargar el archivo');
  }
  return response.blob();
}
