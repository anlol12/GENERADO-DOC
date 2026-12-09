export interface SessionUser {
  id: number;
  nombre_completo: string;
  email: string;
  rol?: string;
  activo?: boolean;
}

// Usuario guardado en localStorage, o null si no hay/está corrupto
export function getSessionUser(): SessionUser | null {
  try {
    const raw = localStorage.getItem('usuario');
    return raw ? (JSON.parse(raw) as SessionUser) : null;
  } catch {
    return null;
  }
}

// Actualiza campos del usuario de sesión guardado
export function updateSessionUser(patch: Partial<SessionUser>): SessionUser | null {
  const current = getSessionUser();
  if (!current) return null;
  const next = { ...current, ...patch };
  localStorage.setItem('usuario', JSON.stringify(next));
  return next;
}

// Borra la sesión y vuelve al login
export function logout(): void {
  localStorage.removeItem('token');
  localStorage.removeItem('usuario');
  // replace: sustituye la entrada actual del historial para que "Atrás" no regrese a la vista protegida.
  window.location.replace('/login');
}
