import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Search, UserRound, X } from 'lucide-react';
import DashboardLayout from '../components/DashboardLayout';
import { apiFetch } from '../utils/api';
import type { AdminUsuario } from '../types/admin';

const input = 'w-full rounded-xl bg-[#e5e5ea] px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-primary';

const EMPTY_FORM = { nombre_completo: '', email: '', correo_invitacion: '', password: '', rol: 'usuario' as 'usuario' | 'admin' };

type CreatedUser = AdminUsuario & { correo_notificacion: string; invitacion_enviada: boolean };

interface PendingAction {
  user: AdminUsuario;
  patch: { activo?: boolean; rol?: 'admin' | 'usuario' };
  title: string;
  message: string;
}

// Arma la confirmación para cambiar el rol
function roleAction(user: AdminUsuario): PendingAction {
  return user.rol === 'admin'
    ? { user, patch: { rol: 'usuario' }, title: 'Cambiar rol a Usuario', message: `¿Seguro que deseas cambiar a ${user.nombre_completo} al rol de Usuario? Perderá el control de administración del sistema.` }
    : { user, patch: { rol: 'admin' }, title: 'Ascender a Administrador', message: `¿Seguro que deseas ascender a ${user.nombre_completo} al rol de Administrador? Tendrá control total del sistema.` };
}

// Arma la confirmación para activar/desactivar
function statusAction(user: AdminUsuario): PendingAction {
  return user.activo
    ? { user, patch: { activo: false }, title: 'Desactivar usuario', message: `¿Seguro que deseas desactivar a ${user.nombre_completo}? No podrá iniciar sesión hasta que se active de nuevo.` }
    : { user, patch: { activo: true }, title: 'Activar usuario', message: `¿Seguro que deseas activar a ${user.nombre_completo}? Podrá volver a iniciar sesión${user.rol === 'admin' ? ' con control total del sistema' : ''}.` };
}

// Gestión de usuarios (admin): invitar, cambiar rol y activar/desactivar
export default function Usuarios() {
  const currentUserId = useMemo<number | null>(() => {
    try { return JSON.parse(localStorage.getItem('usuario') || 'null')?.id ?? null; } catch { return null; }
  }, []);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [sending, setSending] = useState(false);
  const [actionError, setActionError] = useState('');
  const [users, setUsers] = useState<AdminUsuario[]>([]);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(EMPTY_FORM);
  const [inviteNotice, setInviteNotice] = useState<{ ok: boolean; text: string } | null>(null);
  // --- Invitación de usuarios ---
  function openInvite() {
    setForm(EMPTY_FORM);
    setError('');
    setInviteNotice(null);
    setOpen(true);
  }
  // Carga la lista de usuarios
  const load = () => apiFetch<AdminUsuario[]>('/api/admin/usuarios').then(setUsers).catch((e: Error) => setError(e.message)).finally(() => setLoading(false));
  useEffect(() => { void load(); }, []);
  const filtered = useMemo(() => users.filter(u => `${u.nombre_completo} ${u.email}`.toLowerCase().includes(search.toLowerCase())), [users, search]);
  // Crea un usuario
  async function create(e: FormEvent) {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      const created = await apiFetch<CreatedUser>('/api/admin/usuarios', { method: 'POST', body: JSON.stringify({ ...form, correo_invitacion: form.correo_invitacion.trim() || null }) });
      setUsers(current => [created, ...current]); setOpen(false); setForm(EMPTY_FORM);
      setInviteNotice(created.invitacion_enviada
        ? { ok: true, text: `Usuario creado. Invitación enviada a ${created.correo_notificacion}.` }
        : { ok: false, text: `Usuario creado, pero no se pudo enviar la invitación a ${created.correo_notificacion}. Entrégale las credenciales por otro medio.` });
    }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  // Pide confirmación antes de cambiar rol o estado
  function askConfirmation(action: PendingAction) {
    setActionError('');
    setPending(action);
  }
  // Aplica el cambio confirmado
  async function confirmAction() {
    if (!pending || sending) return;
    const { user, patch } = pending;
    setSending(true); setError(''); setActionError('');
    try {
      const updated = await apiFetch<AdminUsuario>(`/api/admin/usuarios/${user.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      setUsers(current => current.map(u => u.id === user.id ? updated : u));
      setPending(null);
    } catch (err) { setActionError((err as Error).message); }
    finally { setSending(false); }
  }
  return <DashboardLayout active="usuarios">
    <div className="mb-7 flex flex-wrap items-center justify-between gap-4"><h1 className="text-[28px] font-bold">Usuarios</h1><button onClick={openInvite} className="rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white">+ Invitar usuario</button></div>
    {inviteNotice && <p role="status" className={`mb-4 break-words text-sm font-semibold ${inviteNotice.ok ? 'text-primary' : 'text-brand-red'}`}>{inviteNotice.text}</p>}
    {error && <p role="alert" className="mb-4 text-sm text-brand-red">{error}</p>}
    <label className="mb-6 flex max-w-sm items-center gap-2 rounded-full bg-[#e5e5ea] px-4"><Search size={18}/><input aria-label="Buscar usuarios" value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar por nombre o correo" className="w-full bg-transparent py-3 text-sm outline-none" /></label>
    {loading && <p className="text-sm text-gray-500">Cargando usuarios…</p>}
    {!loading && !error && users.length === 0 && <p className="text-sm text-gray-500">No hay usuarios registrados.</p>}
    {users.length > 0 && filtered.length === 0 && <p className="text-sm text-gray-500">No se encontraron usuarios.</p>}
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{filtered.map(u => <article key={u.id} className="flex min-w-0 flex-wrap items-center gap-4 rounded-2xl bg-white p-5 shadow-sm"><span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#e5e5ea]"><UserRound/></span><div className="min-w-0 flex-1"><h2 className="truncate font-semibold">{u.nombre_completo}</h2><p className="break-all text-sm text-gray-500">{u.email}</p><div className="mt-2 flex gap-2"><span className="rounded-full bg-primary/10 px-3 py-1 text-xs text-primary">{u.rol}</span><span className={`rounded-full px-3 py-1 text-xs ${u.activo ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>{u.activo ? 'Activo' : 'Inactivo'}</span></div></div>{u.id === currentUserId
      ? <span className="rounded-full border border-card px-3 py-1 text-xs font-semibold text-muted">Sesión actual</span>
      : <div className="flex flex-wrap gap-2"><button type="button" onClick={() => askConfirmation(statusAction(u))} className="rounded-full bg-[#e5e5ea] px-3 py-2 text-xs">{u.activo ? 'Desactivar' : 'Activar'}</button><button type="button" onClick={() => askConfirmation(roleAction(u))} className="rounded-full bg-[#e5e5ea] px-3 py-2 text-xs">Cambiar rol</button></div>}</article>)}</div>
    {pending && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <section role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message" className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <h2 id="confirm-title" className="text-xl font-bold text-main">{pending.title}</h2>
        <div className="mt-3 rounded-xl bg-bg-light px-4 py-3"><p className="break-words text-sm font-semibold text-main">{pending.user.nombre_completo}</p><p className="break-all text-xs text-muted">{pending.user.email}</p></div>
        <p id="confirm-message" className="mt-3 break-words text-sm text-main">{pending.message}</p>
        {actionError && <p role="alert" className="mt-3 text-sm text-brand-red">{actionError}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" autoFocus disabled={sending} onClick={() => setPending(null)} className="rounded-full bg-bg-light px-5 py-2.5 text-sm font-semibold text-main disabled:opacity-60">Cancelar</button>
          <button type="button" disabled={sending} onClick={() => void confirmAction()} className={`rounded-full px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60 ${pending.patch.activo === false ? 'bg-brand-red' : 'bg-primary'}`}>{sending ? 'Enviando…' : 'Confirmar'}</button>
        </div>
      </section>
    </div>}
    {open && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"><form onSubmit={create} autoComplete="off" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"><div className="mb-5 flex items-center justify-between"><h2 className="text-xl font-bold">Invitar usuario</h2><button type="button" aria-label="Cerrar" onClick={() => setOpen(false)}><X/></button></div><div className="space-y-3">
      <input required name="invite-name" autoComplete="off" aria-label="Nombre completo" placeholder="Nombre completo" className={input} value={form.nombre_completo} onChange={e => setForm({...form, nombre_completo:e.target.value})}/>
      <label className="block text-xs font-semibold text-main">Correo de acceso (Inicio de sesión)<input required type="email" name="invite-access-email" autoComplete="off" className={`mt-1 font-normal ${input}`} value={form.email} onChange={e => setForm({...form, email:e.target.value})}/></label>
      <label className="block text-xs font-semibold text-main">Correo para enviar la invitación (opcional)<input type="email" name="invite-delivery-email" autoComplete="off" placeholder={form.email || 'Se usará el correo de acceso'} className={`mt-1 font-normal ${input}`} value={form.correo_invitacion} onChange={e => setForm({...form, correo_invitacion:e.target.value})}/><span className="mt-1 block font-normal text-muted">Si lo dejas vacío, se enviará al correo de acceso.</span></label>
      <input required minLength={8} type="password" name="invite-initial-password" autoComplete="new-password" aria-label="Contraseña inicial" placeholder="Contraseña inicial (mín. 8)" className={input} value={form.password} onChange={e => setForm({...form, password:e.target.value})}/><select className={input} value={form.rol} onChange={e => setForm({...form, rol:e.target.value as 'admin'|'usuario'})}><option value="usuario">Usuario</option><option value="admin">Administrador</option></select></div>{error && <p className="mt-3 text-sm text-brand-red">{error}</p>}<button disabled={busy} className="mt-5 w-full rounded-full bg-primary py-3 font-semibold text-white disabled:opacity-60">{busy ? 'Creando…' : 'Crear usuario'}</button></form></div>}
  </DashboardLayout>;
}
