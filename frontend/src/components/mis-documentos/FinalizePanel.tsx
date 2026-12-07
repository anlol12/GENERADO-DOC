import { CheckCircle2, Download, Mail } from 'lucide-react';
import type { UserDocItem } from './types';

interface FinalizePanelProps {
  doc: UserDocItem;
  locked: boolean;
  userEmail: string;
  mailSentNotice: string;
  downloading: boolean;
  sendingMail: boolean;
  onDownload: () => void;
  onRequestEdit: () => void;
  onFinish: () => void;
}

export function FinalizePanel({ doc, locked, userEmail, mailSentNotice, downloading, sendingMail, onDownload, onRequestEdit, onFinish }: FinalizePanelProps) {
  return (
                <section className="rounded-[15px] bg-white p-5 shadow-sm">
                  <div className="mb-3 flex items-center gap-2">
                    <Mail className="h-4 w-4 text-primary" />
                    <h3 className="text-sm font-bold text-main">Finalizar documento</h3>
                  </div>
                  <p className="mb-3 text-[11px] text-muted">
                    El documento se enviará a tu correo de cuenta y a la bandeja de la empresa:
                  </p>

                  {locked ? (
                    <div className="space-y-3">
                      <div className="flex items-start gap-2 rounded-[10px] bg-green-50 p-3 text-sm font-semibold text-green-700">
                        <CheckCircle2 className="h-5 w-5 shrink-0" />
                        <span>Documento terminado y bloqueado. {mailSentNotice}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDownload()}
                        disabled={downloading}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-[20px] border border-primary bg-white px-4 py-2.5 text-xs font-semibold text-primary disabled:opacity-60"
                      >
                        <Download className="h-3.5 w-3.5" />
                        {downloading ? 'Descargando…' : 'Descargar copia'}
                      </button>
                      {doc.respuestaAdminEdicion && doc.respuestaAdminEdicion !== 'Aprobado' && (
                        <p className="break-words rounded-[10px] bg-brand-red/10 px-3 py-2 text-xs font-semibold text-brand-red">
                          Respuesta del administrador: {doc.respuestaAdminEdicion}
                        </p>
                      )}
                      {!doc.revocadoEnOrigen && (doc.solicitudEdicionPendiente ? (
                        <p className="rounded-[10px] bg-amber-100 px-3 py-2 text-center text-xs font-semibold text-amber-800">
                          Solicitud en revisión por el administrador
                        </p>
                      ) : (
                        <button
                          type="button"
                          onClick={onRequestEdit}
                          className="w-full rounded-[20px] bg-primary px-4 py-2.5 text-xs font-semibold text-white hover:bg-primary-dark"
                        >
                          Solicitar permiso para modificar
                        </button>
                      ))}
                    </div>
                  ) : <div className="flex flex-col gap-3">
                    <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted">
                      Correo de destino
                      <input
                        type="email"
                        readOnly
                        value={userEmail}
                        placeholder="tucorreo@ejemplo.com"
                        className="w-full rounded-[10px] bg-bg-light px-3 py-2 text-xs font-medium text-main outline-none focus:ring-2 focus:ring-primary/40"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={onFinish}
                      disabled={sendingMail || !!doc.revocadoEnOrigen}
                      className="mt-1 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-[20px] border-none bg-primary px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-primary-dark disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Terminé el documento
                    </button>

                  </div>}
                </section>
  );
}
