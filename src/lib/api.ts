import type { CarSpecs, Sighting, SpecsJson } from '../types';

const TOKEN = 'carsnap-session';

export const isLoggedIn = () => !!localStorage.getItem(TOKEN);

// La sesión empieza con el nombre: "usuario.firma".
export const sessionUser = () => localStorage.getItem(TOKEN)?.replace(/\.[^.]*$/, '') ?? '';

export function logout() {
  localStorage.removeItem(TOKEN);
  location.reload();
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const token = localStorage.getItem(TOKEN);
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  // Sesión vencida (p. ej. cambió la contraseña): de vuelta al login.
  if (res.status === 401 && token) {
    localStorage.removeItem(TOKEN);
    location.reload();
  }
  if (!res.ok) throw new Error(body.error ?? `Error ${res.status}`);
  return body as T;
}

export async function login(user: string, password: string): Promise<void> {
  const { token } = await call<{ token: string }>('/api/login', {
    method: 'POST',
    body: JSON.stringify({ user, password }),
  });
  localStorage.setItem(TOKEN, token);
}

export function analyzeCarImage(base64: string): Promise<CarSpecs> {
  return call('/api/analyze', { method: 'POST', body: JSON.stringify({ base64 }) });
}

export interface SavePayload {
  photo: string;
  marca: string;
  modelo: string;
  año: number | null;
  specs: SpecsJson;
  latitude: number | null;
  longitude: number | null;
  taken_at: string;
  source: 'camera' | 'gallery';
}

export async function saveSighting(payload: SavePayload): Promise<void> {
  await call('/api/sightings', { method: 'POST', body: JSON.stringify(payload) });
}

export async function deleteSighting(id: string): Promise<void> {
  await call(`/api/sightings?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function getSightings(): Promise<Sighting[]> {
  return call('/api/sightings');
}
