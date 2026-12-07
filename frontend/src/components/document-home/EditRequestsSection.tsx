import type { EditRequest } from '../../store/documentStore';

interface EditRequestsSectionProps {
  requests: EditRequest[];
  loading: boolean;
  error: string;
  resolvingId: number | null;
  resolve: (id: number, aprobar: boolean) => void;
}

export function EditRequestsSection({ requests, loading, error, resolvingId, resolve }: EditRequestsSectionProps) {
  return (
      <section className="mb-5 rounded-[15px] bg-white p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-main">Solicitudes de modificación pendientes</h2>
          <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">{loading ? '…' : requests.length}</span>
        </div>
        {loading ? (
          <p className="mt-3 text-sm text-muted">Cargando solicitudes…</p>
        ) : requests.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No hay solicitudes pendientes.</p>
        ) : (
          <div className="mt-4 divide-y divide-bg-light">
            {requests.map((request) => (
              <div key={request.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0 flex-1 basis-[260px]">
                  <p className="text-sm font-semibold text-main">{request.usuario_nombre} — {request.doc_name}</p>
                  <p className="text-xs text-muted">{request.usuario_email} · {new Date(request.solicitado_en).toLocaleString()}</p>
                  <p className="mt-2 whitespace-pre-wrap break-words rounded-[10px] bg-bg-light px-3 py-2 text-xs text-main">{request.motivo}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={resolvingId !== null} onClick={() => resolve(request.id, true)} className="rounded-full bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-primary-dark disabled:opacity-60">Aceptar y desbloquear</button>
                  <button type="button" disabled={resolvingId !== null} onClick={() => resolve(request.id, false)} className="rounded-full border border-brand-red px-4 py-2 text-xs font-semibold text-brand-red disabled:opacity-60">Rechazar</button>
                </div>
              </div>
            ))}
          </div>
        )}
        {error && <p className="mt-3 text-xs font-semibold text-brand-red">{error}</p>}
      </section>
  );
}
