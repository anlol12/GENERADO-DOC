import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { FileText } from 'lucide-react';
import { ErrorAlert } from '../components/login/ErrorAlert';
import { ExpiredPasswordModal } from '../components/login/ExpiredPasswordModal';
import { LoginForm } from '../components/login/LoginForm';
import { PasswordRecovery } from '../components/login/PasswordRecovery';
import { SetupAdminForm } from '../components/login/SetupAdminForm';
import { CONNECTION_ERROR } from '../components/login/shared';
import type { LoginResponse } from '../components/login/shared';
import { API_URL, apiFetch, rawApiFetch } from '../utils/api';

// Guarda la sesión y redirige: admin al resumen, usuario al inicio
function enterApp(session: LoginResponse) {
  localStorage.setItem('token', session.access_token);
  localStorage.setItem('usuario', JSON.stringify(session.usuario));
  window.location.assign(session.usuario.rol === 'admin' ? '/resumen' : '/inicio');
}

// POST JSON sin sesión (login y recuperación)
function postJson(path: string, body: unknown, headers: Record<string, string> = {}) {
  return rawApiFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
}

// Pantalla de acceso: login, primer admin, recuperación y cambio de contraseña vencida
export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nombre, setNombre] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [statusFailed, setStatusFailed] = useState(false);
  const [statusAttempt, setStatusAttempt] = useState(0);
  const [expired, setExpired] = useState(() => new URLSearchParams(window.location.search).get('expired') === '1');
  const [pendingSession, setPendingSession] = useState<LoginResponse | null>(null);

  // Consulta si el sistema necesita crear el primer administrador
  useEffect(() => {
    apiFetch<{ needs_setup: boolean }>('/api/auth/setup-status', { signal: AbortSignal.timeout(10000) })
      .then((data) => setNeedsSetup(data.needs_setup))
      .catch(() => setStatusFailed(true));
  }, [statusAttempt]);

  // Reintenta la consulta de estado del sistema
  function retryStatus() {
    setStatusFailed(false);
    setStatusAttempt((attempt) => attempt + 1);
  }

  // Ejecuta una petición con indicador de ocupado y error de conexión
  async function submit(request: () => Promise<void>) {
    setBusy(true);
    try { await request(); }
    catch { setError(CONNECTION_ERROR); }
    finally { setBusy(false); }
  }

  // Inicia sesión; maneja contraseña vencida
  function handleLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    void submit(async () => {
      const response = await postJson('/api/auth/login', { email, password });
      const data = await response.json() as LoginResponse & { detail?: string };
      if (!response.ok) { setError(data.detail || CONNECTION_ERROR); return; }
      if (data.requiere_cambio_password) {
        setNewPassword('');
        setConfirmPassword('');
        setExpired(false);
        setPendingSession(data);
        return;
      }
      enterApp(data);
    });
  }

  // Crea el primer administrador
  function handleSetup(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (password !== confirmPassword) { setError('Las contraseñas no coinciden.'); return; }
    void submit(async () => {
      const response = await postJson('/api/auth/setup-admin', { nombre_completo: nombre, email, password });
      const data = await response.json() as LoginResponse & { detail?: string };
      if (!response.ok) {
        if (response.status === 403) { setNeedsSetup(false); setPassword(''); setConfirmPassword(''); }
        setError(data.detail || 'No se pudo crear el administrador.');
        return;
      }
      enterApp(data);
    });
  }

  // Cambia la contraseña vencida y entra a la app
  function handleExpiredPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!pendingSession) return;
    if (newPassword.length < 8) { setError('La contraseña nueva debe tener al menos 8 caracteres.'); return; }
    if (newPassword !== confirmPassword) { setError('Las contraseñas no coinciden.'); return; }
    if (newPassword === password) { setError('La contraseña nueva debe ser distinta a la actual.'); return; }
    void submit(async () => {
      const response = await postJson(
        '/api/auth/cambiar-password-periodico',
        { password_actual: password, password_nueva: newPassword },
        { Authorization: `Bearer ${pendingSession.access_token}` },
      );
      if (response.status === 401) { setPendingSession(null); setPassword(''); setExpired(true); return; }
      if (!response.ok) {
        const data = await response.json().catch(() => ({})) as { detail?: string };
        setError(data.detail || 'No se pudo actualizar la contraseña.');
        return;
      }
      enterApp(pendingSession);
    });
  }

  // Sale del flujo de recuperación
  function exitRecovery(passwordChanged: boolean) {
    setRecovering(false);
    setError(null);
    if (passwordChanged) setPassword('');
  }

  return (
    <div className="relative flex min-h-screen w-full flex-col overflow-x-hidden bg-bg-light md:flex-row">
      <div className="flex flex-1 flex-col justify-center gap-[30px] bg-primary p-10 text-white">
        <h2 className="max-w-[420px] text-[22px] font-semibold leading-[1.4]">"Deja de rellenar plantillas, construye tu contrato contigo mismo"</h2>
        <FileText className="h-[60px] w-[60px] opacity-90" strokeWidth={2} />
      </div>
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-[340px]">
          {needsSetup === null && !statusFailed && <p className="text-center text-sm text-muted">Cargando…</p>}
          {needsSetup === null && statusFailed && (
            <div className="flex flex-col gap-4">
              <ErrorAlert error={`No se pudo verificar el estado del sistema. Comprueba que el servidor esté encendido en ${API_URL} y vuelve a intentarlo.`} />
              <button type="button" onClick={retryStatus} className="rounded-[20px] bg-primary p-3 text-center font-semibold text-white hover:bg-primary-dark">
                Reintentar
              </button>
            </div>
          )}
          {needsSetup === true && (
            <SetupAdminForm
              nombre={nombre} email={email} password={password} confirmPassword={confirmPassword} error={error} busy={busy}
              onNombre={setNombre} onEmail={setEmail} onPassword={setPassword} onConfirm={setConfirmPassword} onSubmit={handleSetup}
            />
          )}
          {pendingSession && (
            <ExpiredPasswordModal
              newPassword={newPassword} confirmPassword={confirmPassword} error={error} busy={busy}
              onNewPassword={setNewPassword} onConfirm={setConfirmPassword} onSubmit={handleExpiredPassword}
              onCancel={() => { setPendingSession(null); setPassword(''); setError(null); }}
            />
          )}
          {needsSetup === false && !recovering && (
            <LoginForm
              email={email} password={password} error={error} expired={expired} busy={busy}
              onEmail={setEmail} onPassword={setPassword} onSubmit={handleLogin}
              onForgot={() => { setRecovering(true); setError(null); }}
            />
          )}
          {recovering && <PasswordRecovery email={email} onEmail={setEmail} onExit={exitRecovery} />}
        </div>
      </div>
    </div>
  );
}
