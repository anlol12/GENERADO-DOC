import { X } from 'lucide-react';
import { Link } from "./Link";
import { logout } from '../utils/session';

export type AdminPage = 'resumen' | 'usuarios' | 'reportes' | 'configuracion' | 'documentos';

interface AdminSidebarProps { active: AdminPage; role?: string; open?: boolean; onNavigate?: () => void; onClose?: () => void }

const adminItems: { id: AdminPage; label: string; href: string }[] = [
  { id: 'resumen', label: 'Resumen', href: '/resumen' },
  { id: 'usuarios', label: 'Usuarios', href: '/usuarios' },
  { id: 'reportes', label: 'Reportes', href: '/reportes' },
  { id: 'configuracion', label: 'Configuración', href: '/configuracion' },
  { id: 'documentos', label: 'Documentos', href: '/admin/documentos' },
];

export default function AdminSidebar({ active, role = 'Admin', open = false, onNavigate, onClose }: AdminSidebarProps) {
  return (
    <aside className={`fixed inset-y-0 left-0 z-50 flex h-dvh w-[240px] shrink-0 flex-col justify-between gap-3 overflow-y-auto border-r border-[#e0e0e0] bg-white p-4 transition-transform duration-200 lg:sticky lg:bottom-auto lg:top-0 lg:h-screen lg:translate-x-0 [@media(min-height:600px)]:gap-[30px] [@media(min-height:600px)]:p-[25px] ${open ? 'translate-x-0' : '-translate-x-full'}`}>
      <div className="flex shrink-0 justify-end lg:hidden [@media(min-height:600px)]:-mb-5">
        <button type="button" aria-label="Cerrar menu" onClick={onClose} className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white shadow"><X className="h-5 w-5" /></button>
      </div>
      <Link href="/inicio" className="mx-auto block w-full max-w-[185px] shrink-0 cursor-pointertransition-transform duration-200 hover:-translate-y-0.5">
        <img src="/logo.jpg" alt="Creativa Studios" width={447} height={100} className="mx-auto block h-auto w-full max-w-[185px] rounded-xl object-contain" />
      </Link>

      <nav className="flex flex-1 flex-col gap-2.5">
        <p className="mb-2.5 text-center text-sm font-black">{role}</p>
        {adminItems.map((item) => (
          <Link
            onClick={onNavigate}
            key={item.id}
            href={item.href}
            className={`cursor-pointer rounded-[20px] px-[15px] py-2.5 text-sm transition-all duration-200 ${
              item.id === active
                ? 'bg-primary font-semibold text-white'
                : 'bg-white font-medium text-main hover:bg-[#f0f0f0]'
            }`}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      <div className="mt-auto flex shrink-0 flex-col gap-2.5 border-t border-[#e0e0e0] pt-3">
        <button
          type="button"
          onClick={logout}
          className="cursor-pointer rounded-[15px] bg-card px-2.5 py-2 text-center text-[13px] font-semibold text-main transition-colors duration-200 hover:bg-card-hover"
        >
          Cerrar sesión ➔
        </button>
      </div>
    </aside>
  );
}
