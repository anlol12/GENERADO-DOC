import { MIN_MOTIVO } from './docState';
import type { FormEvent } from 'react';

interface EditRequestModalProps {
  documentName: string;
  motivo: string;
  error: string;
  sending: boolean;
  onChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onClose: () => void;
}

export function EditRequestModal({ documentName, motivo, error, sending, onChange, onSubmit, onClose }: EditRequestModalProps) {
  return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <section role="dialog" aria-modal="true" aria-labelledby="edit-request-title" className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-[20px] bg-white p-6 shadow-xl">
              <h2 id="edit-request-title" className="mb-2 text-xl font-bold text-main">Solicitar permiso para modificar</h2>
              <p className="mb-4 text-sm text-muted">Explica por qué necesitas volver a llenar o modificar «{documentName}».</p>
              <form onSubmit={onSubmit} className="space-y-3">
                <textarea
                  required
                  autoFocus
                  rows={4}
                  value={motivo}
                  onChange={(e) => onChange(e.target.value)}
                  aria-label="Motivo de la solicitud"
                  placeholder="Escribe el motivo (mínimo 10 caracteres)…"
                  className="w-full rounded-[10px] bg-bg-light px-3 py-2.5 text-sm text-main outline-none focus:ring-2 focus:ring-primary/40"
                />
                {error && <p className="text-xs font-semibold text-brand-red">{error}</p>}
                <div className="flex flex-wrap justify-end gap-2">
                  <button type="button" onClick={onClose} className="rounded-[20px] bg-bg-light px-4 py-2.5 text-xs font-semibold text-main">Cancelar</button>
                  <button disabled={sending || motivo.trim().length < MIN_MOTIVO} className="rounded-[20px] bg-primary px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-60">{sending ? 'Enviando…' : 'Enviar solicitud'}</button>
                </div>
              </form>
            </section>
          </div>
  );
}
