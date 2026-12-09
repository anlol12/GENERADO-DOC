import type { FormEvent } from 'react';
import { ErrorAlert } from './ErrorAlert';
import { FIELD_CLASS } from './shared';

interface SetupAdminFormProps {
  nombre: string;
  email: string;
  password: string;
  confirmPassword: string;
  error: string | null;
  busy: boolean;
  onNombre: (value: string) => void;
  onEmail: (value: string) => void;
  onPassword: (value: string) => void;
  onConfirm: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

export function SetupAdminForm(props: SetupAdminFormProps) {
  return (
    <form onSubmit={props.onSubmit} className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-bold text-main">Configuración Inicial — Crear Administrador Principal</h1>
        <p className="mt-1 text-sm text-muted">No hay ningún administrador activo. Crea uno para continuar.</p>
      </div>
      <ErrorAlert error={props.error} />
      <input required autoComplete="name" placeholder="Nombre completo" value={props.nombre} onChange={(e) => props.onNombre(e.target.value)} className={FIELD_CLASS} />
      <input required type="email" autoComplete="email" placeholder="Correo electrónico" value={props.email} onChange={(e) => props.onEmail(e.target.value)} className={FIELD_CLASS} />
      <input required minLength={8} type="password" autoComplete="new-password" placeholder="Contraseña (mín. 8)" value={props.password} onChange={(e) => props.onPassword(e.target.value)} className={FIELD_CLASS} />
      <input required minLength={8} type="password" autoComplete="new-password" placeholder="Confirma la contraseña" value={props.confirmPassword} onChange={(e) => props.onConfirm(e.target.value)} className={FIELD_CLASS} />
      <button type="submit" disabled={props.busy} className="rounded-[20px] bg-primary p-3 text-center font-semibold text-white hover:bg-primary-dark disabled:opacity-60">
        {props.busy ? 'Creando…' : 'Crear administrador'}
      </button>
    </form>
  );
}
