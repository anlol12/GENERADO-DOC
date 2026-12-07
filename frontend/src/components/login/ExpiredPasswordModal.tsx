import type { FormEvent } from 'react';
import { ErrorAlert } from './ErrorAlert';
import { FIELD_CLASS } from './shared';

interface ExpiredPasswordModalProps {
  newPassword: string;
  confirmPassword: string;
  error: string | null;
  busy: boolean;
  onNewPassword: (value: string) => void;
  onConfirm: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}

export function ExpiredPasswordModal(props: ExpiredPasswordModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <form role="dialog" aria-modal="true" aria-labelledby="expired-password-title" onSubmit={props.onSubmit} className="flex max-h-[90dvh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-[20px] bg-white p-6 shadow-xl">
        <div>
          <h2 id="expired-password-title" className="text-xl font-bold text-main">Actualización de contraseña (Política de 6 meses)</h2>
          <p className="mt-1 text-sm text-muted">Han pasado 6 meses desde tu último cambio. Crea una contraseña nueva para entrar.</p>
        </div>
        <ErrorAlert error={props.error} />
        <input required autoFocus minLength={8} type="password" autoComplete="new-password" aria-label="Contraseña nueva" placeholder="Contraseña nueva (mín. 8)" value={props.newPassword} onChange={(e) => props.onNewPassword(e.target.value)} className={FIELD_CLASS} />
        <input required minLength={8} type="password" autoComplete="new-password" aria-label="Confirma la contraseña nueva" placeholder="Confirma la contraseña nueva" value={props.confirmPassword} onChange={(e) => props.onConfirm(e.target.value)} className={FIELD_CLASS} />
        <button type="submit" disabled={props.busy} className="rounded-[20px] bg-primary p-3 font-semibold text-white hover:bg-primary-dark disabled:opacity-60">
          {props.busy ? 'Guardando…' : 'Actualizar y entrar'}
        </button>
        <button type="button" disabled={props.busy} onClick={props.onCancel} className="text-xs font-semibold text-primary hover:underline">
          Cancelar y volver al inicio de sesión
        </button>
      </form>
    </div>
  );
}
