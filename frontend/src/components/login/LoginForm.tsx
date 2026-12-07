import type { FormEvent } from 'react';
import { SESSION_EXPIRED_MESSAGE } from '../../utils/api';
import { ErrorAlert } from './ErrorAlert';
import { FIELD_CLASS } from './shared';

interface LoginFormProps {
  email: string;
  password: string;
  error: string | null;
  expired: boolean;
  busy: boolean;
  onEmail: (value: string) => void;
  onPassword: (value: string) => void;
  onForgot: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

export function LoginForm(props: LoginFormProps) {
  return (
    <form onSubmit={props.onSubmit} className="flex flex-col gap-5">
      {props.expired && <p role="status" className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs font-semibold text-primary">{SESSION_EXPIRED_MESSAGE}</p>}
      <ErrorAlert error={props.error} />
      <input type="email" placeholder="Correo electrónico" required value={props.email} onChange={(e) => props.onEmail(e.target.value)} className={FIELD_CLASS} />
      <div>
        <input type="password" placeholder="Contraseña" required value={props.password} onChange={(e) => props.onPassword(e.target.value)} className={FIELD_CLASS} />
        <button type="button" onClick={props.onForgot} className="mt-2 text-xs font-semibold text-primary hover:underline">¿Olvidaste tu contraseña?</button>
      </div>
      <button type="submit" disabled={props.busy} className="rounded-[20px] bg-primary p-3 text-center font-semibold text-white hover:bg-primary-dark disabled:opacity-60">
        {props.busy ? 'Verificando…' : 'Iniciar sesión'}
      </button>
    </form>
  );
}
