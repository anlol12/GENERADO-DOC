import type { FormEvent } from 'react';

interface ConfirmSendModalProps {
  userEmail: string;
  receiverEmail: string;
  sending: boolean;
  onSubmit: (event: FormEvent) => void;
  onClose: () => void;
}

export function ConfirmSendModal({ userEmail, receiverEmail, sending, onSubmit, onClose }: ConfirmSendModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="confirm-send-title" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[20px] bg-white p-6 shadow-xl">
        <h2 id="confirm-send-title" className="mb-2 text-xl font-bold text-main">Confirmar envío</h2>
        <p className="mb-4 text-sm text-muted">El documento se generará y se enviará por correo.</p>
        <form onSubmit={onSubmit} className="space-y-4">
          <label className="block text-xs font-semibold text-muted">
            Tu correo
            <input readOnly type="email" value={userEmail} className="mt-1 w-full rounded-[10px] bg-bg-light px-3 py-2.5 text-sm text-main" />
          </label>
          <label className="block text-xs font-semibold text-muted">
            Correo de recepción de la empresa
            <input readOnly value={receiverEmail} className="mt-1 w-full rounded-[10px] bg-bg-light px-3 py-2.5 text-sm text-muted" />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-[20px] bg-bg-light px-4 py-2.5 text-xs font-semibold text-main">Cancelar</button>
            <button disabled={sending} className="rounded-[20px] bg-primary px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-60">
              {sending ? 'Generando y enviando documento…' : 'Confirmar y enviar documento'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
