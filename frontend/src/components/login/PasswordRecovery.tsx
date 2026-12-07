import { useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { apiFetch } from '../../utils/api';

const INPUT_CLASS = 'w-full rounded-lg border border-[#ddd] bg-white px-4 py-3 text-sm';
const BUTTON_CLASS = 'w-full rounded-[20px] bg-primary p-3 font-semibold text-white disabled:opacity-60';

interface PasswordRecoveryProps {
  email: string;
  onEmail: (value: string) => void;
  onExit: (passwordChanged: boolean) => void;
}

export function PasswordRecovery({ email, onEmail, onExit }: PasswordRecoveryProps) {
  const [step, setStep] = useState<'request' | 'reset' | 'done'>('request');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function requestCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await apiFetch<{ message: string }>('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
      setStep('reset');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function reset(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 8) { setError('La contraseña debe tener al menos 8 caracteres.'); return; }
    if (newPassword !== confirmPassword) { setError('Las contraseñas no coinciden.'); return; }
    setBusy(true);
    try {
      const verified = await apiFetch<{ valid: boolean; message: string }>('/api/auth/verify-reset-code', { method: 'POST', body: JSON.stringify({ email, code }) });
      if (!verified.valid) throw new Error(verified.message || 'El código no es válido.');
      await apiFetch<{ message: string }>('/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ email, code, new_password: newPassword }) });
      setStep('done');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (step === 'done') {
    return (
      <div className="space-y-4 text-center">
        <h1 className="text-xl font-bold">Contraseña actualizada</h1>
        <p className="text-sm text-muted">Ya puedes iniciar sesión con tu nueva contraseña.</p>
        <button onClick={() => onExit(true)} className="w-full rounded-[20px] bg-primary p-3 font-semibold text-white">Volver al inicio de sesión</button>
      </div>
    );
  }

  const alert = error && <p role="alert" className="text-sm text-brand-red">{error}</p>;

  if (step === 'request') {
    return (
      <form onSubmit={requestCode} className="space-y-4">
        <button type="button" onClick={() => onExit(false)} className="flex items-center gap-1 text-sm text-primary"><ArrowLeft size={16} />Volver al inicio de sesión</button>
        <h1 className="text-xl font-bold">Recuperar contraseña</h1>
        <p className="text-sm text-muted">Te enviaremos un código de 6 dígitos a tu correo.</p>
        <input required type="email" value={email} onChange={(e) => onEmail(e.target.value)} placeholder="Correo electrónico" className={INPUT_CLASS} />
        {alert}
        <button disabled={busy} className={BUTTON_CLASS}>{busy ? 'Enviando…' : 'Enviar código'}</button>
      </form>
    );
  }

  return (
    <form onSubmit={reset} className="space-y-4">
      <h1 className="text-xl font-bold">Crea una nueva contraseña</h1>
      <p className="text-sm text-muted">Ingresa el código enviado a {email}.</p>
      <input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="Código de 6 dígitos" className={INPUT_CLASS} />
      <div className="relative">
        <input required minLength={8} type={showPassword ? 'text' : 'password'} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Nueva contraseña (mín. 8)" className={`${INPUT_CLASS} pr-12`} />
        <button type="button" aria-label="Mostrar u ocultar contraseña" onClick={() => setShowPassword((v) => !v)} className="absolute right-3 top-3 text-muted">
          {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      <input required minLength={8} type={showPassword ? 'text' : 'password'} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Confirma la contraseña" className={INPUT_CLASS} />
      {alert}
      <button disabled={busy} className={BUTTON_CLASS}>{busy ? 'Guardando…' : 'Cambiar contraseña'}</button>
    </form>
  );
}
