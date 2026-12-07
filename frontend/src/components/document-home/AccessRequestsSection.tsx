import type { AccessRequest } from '../../store/documentStore';

interface AccessRequestsSectionProps {
  requests: AccessRequest[];
  loading: boolean;
  error: string;
  resolvingId: number | null;
  resolve: (id: number, aprobar: boolean) => void;
}

export function AccessRequestsSection({ requests, loading, error, resolvingId, resolve }: AccessRequestsSectionProps) {
  return (
        <section className="rounded-[15px] bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-main">Solicitudes de acceso para llenar</h2>
            <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">{loading ? '…' : requests.length}</span>
          </div>
          {loading ? <p className="mt-3 text-sm text-muted">Cargando solicitudes…</p> : requests.length === 0 ? <p className="mt-3 text-sm text-muted">No hay solicitudes pendientes.</p> :
            <div className="mt-4 divide-y divide-bg-light">{requests.map((request) => <div key={request.doc_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div><p className="text-sm font-semibold text-main">{request.usuario_nombre} — {request.doc_name}</p><p className="text-xs text-muted">{request.usuario_email} · {new Date(request.solicitado_en).toLocaleString()}</p></div>
              <div className="flex gap-2"><button type="button" disabled={resolvingId === request.doc_id} onClick={() => resolve(request.doc_id, true)} className="rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60">Aprobar acceso</button><button type="button" disabled={resolvingId === request.doc_id} onClick={() => resolve(request.doc_id, false)} className="rounded-full border border-brand-red px-4 py-2 text-xs font-semibold text-brand-red disabled:opacity-60">Rechazar</button></div>
            </div>)}</div>}
          {error && <p className="mt-3 text-xs font-semibold text-brand-red">{error}</p>}
        </section>
  );
}
