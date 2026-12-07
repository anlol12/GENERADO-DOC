import { Download, RefreshCw } from 'lucide-react';
import { isFinished, hasValues, docSubtitle } from './docState';
import type { UserDocItem } from './types';

interface DocumentListProps {
  documents: UserDocItem[];
  loadingList: boolean;
  refreshing: boolean;
  errorNotice: string;
  downloadingId: string | null;
  onRefresh: () => void;
  onOpen: (doc: UserDocItem) => void;
  onRequestAccess: (doc: UserDocItem) => void;
  onDownload: (doc: UserDocItem) => void;
}

export function DocumentList({ documents, loadingList, refreshing, errorNotice, downloadingId, onRefresh, onOpen, onRequestAccess, onDownload }: DocumentListProps) {
  return (
          <div className="max-w-[760px]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-[26px] font-bold text-main">Mis documentos</h2>
                <p className="text-sm font-semibold text-primary underline">
                  {documents.filter(isFinished).length}-completados
                </p>
              </div>
              <button type="button" onClick={onRefresh} disabled={refreshing} className="inline-flex items-center gap-2 rounded-[20px] bg-white px-4 py-2 text-xs font-semibold text-primary shadow-sm disabled:opacity-60"><RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />Recargar plantilla</button>
            </div>

            {errorNotice && (
              <p className="mt-4 rounded-[10px] bg-brand-red/10 px-4 py-2 text-xs font-semibold text-brand-red">
                {errorNotice}
              </p>
            )}

            {loadingList ? (
              <p className="mt-6 text-sm text-muted">Cargando documentos…</p>
            ) : documents.length === 0 ? (
              <p className="mt-6 text-sm text-muted">
                No hay documentos disponibles por el momento.
              </p>
            ) : (
              <div className="mt-6 flex flex-col gap-3">
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    className={`flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-[14px] bg-card px-4 py-3 transition-colors duration-200 hover:bg-card-hover ${
                      doc.visto ? '' : 'shadow-[0_4px_12px_rgba(0,0,0,0.16)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onOpen(doc)}
                      className="min-w-0 flex-1 basis-[160px] cursor-pointer text-left"
                    >
                      <span className="block truncate text-sm font-bold text-main">{doc.name}</span>
                      <span className="block text-[11px] text-[#555]">{docSubtitle(doc)}</span>
                    </button>

                    <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                      {doc.revocadoEnOrigen && (doc.accesoSolicitado
                        ? <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">Solicitud de acceso enviada</span>
                        : <button type="button" onClick={(e) => { e.stopPropagation(); onRequestAccess(doc); }} className="rounded-full bg-primary px-3 py-1 text-xs font-semibold text-white">Solicitar acceso para llenar</button>)}
                      <span className={`rounded-full bg-white px-3.5 py-1 text-xs font-bold ${isFinished(doc) ? 'text-emerald-600' : 'text-primary'}`}>
                        {isFinished(doc) ? 'Completado' : hasValues(doc) ? 'En progreso' : 'Pendiente'}
                      </span>
                      <button
                        type="button"
                        aria-label={`Descargar ${doc.name}`}
                        title="Descargar PDF"
                        disabled={downloadingId !== null}
                        onClick={(e) => { e.stopPropagation(); onDownload(doc); }}
                        className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-main hover:bg-white disabled:opacity-50"
                      >
                        <Download className={`h-4 w-4 ${downloadingId === doc.id ? 'animate-pulse' : ''}`} strokeWidth={2.5} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
  );
}
