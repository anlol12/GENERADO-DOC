import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import TopHeader from '../components/TopHeader';
import PageFooter from '../components/PageFooter';
import { DocumentList } from '../components/mis-documentos/DocumentList';
import { FieldsForm } from '../components/mis-documentos/FieldsForm';
import { FinalizePanel } from '../components/mis-documentos/FinalizePanel';
import { DocumentPreview } from '../components/mis-documentos/DocumentPreview';
import { EditRequestModal } from '../components/mis-documentos/EditRequestModal';
import { ConfirmSendModal } from '../components/mis-documentos/ConfirmSendModal';
import { MIN_MOTIVO, resolveBoxValue } from '../components/mis-documentos/docState';
import { API_URL, apiFetch, apiFetchBlob, authHeaders, sessionFetch } from '../utils/api';
import { getSessionUser } from '../utils/session';
import { renderPdfPages } from '../utils/renderPdfPages';
import { formatFieldValue } from '../utils/formatFieldValue';
import { pdfFileName } from '../utils/pdf';
import { boxInstance } from '../components/editor/editorUtils';
import { usePageRects } from '../hooks/usePageRects';
import type { UserDocItem } from '../components/mis-documentos/types';
import type { FieldLabel, MappedBox } from '../types/editor';

// Extrae el mensaje de error del backend
async function readServerError(res: Response): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as { detail?: unknown };
  const detail = typeof body.detail === 'string' ? body.detail : '';
  return `${res.status}${detail ? ` - ${detail}` : ''}`;
}
const PDF_SCALE = 1.5;

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

const AUTOSAVE_MS = 600;

export default function MisDocumentos() {
  // Vista del usuario: lista sus documentos, llena campos con vista previa en vivo, guarda borrador y envía
  const usuario = useMemo(() => getSessionUser(), []);

  const [documents, setDocuments] = useState<UserDocItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [selectedDoc, setSelectedDoc] = useState<UserDocItem | null>(null);
  const [docFile, setDocFile] = useState<File | null>(null);
  const [loadingDocFile, setLoadingDocFile] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [formValues, setFormValues] = useState<Record<string, string>>({});

  const correoRecepcion = selectedDoc?.correoRecepcion ?? '';
  const [sendingMail, setSendingMail] = useState(false);
  const [mailSentNotice, setMailSentNotice] = useState('');
  const [generatedUrl, setGeneratedUrl] = useState('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [sendingRequest, setSendingRequest] = useState(false);
  const [requestError, setRequestError] = useState('');
  const [errorNotice, setErrorNotice] = useState('');
  const [confirmSend, setConfirmSend] = useState(false);
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const dirtyRef = useRef(false);
  const locked = !!selectedDoc?.bloqueadoPorEnvio;
  const readOnly = locked || !!selectedDoc?.revocadoEnOrigen;

  const hostRef = useRef<HTMLDivElement>(null);
  const { pageRects, setPageRects, measurePages } = usePageRects(hostRef, 100);

  // --- Carga de documentos del usuario ---
  // Carga la lista de documentos asignados
  useEffect(() => {
    if (!usuario?.id) return;
    setLoadingList(true);
    sessionFetch(`${API_URL}/api/usuario/${usuario.id}/documentos`, { headers: authHeaders(), cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : []))
      .then(async (data: UserDocItem[]) => {
        setDocuments(data);

        const docId = new URLSearchParams(window.location.search).get('doc');
        if (!docId) return;
        const assigned = data.find((d) => d.id === docId);
        if (assigned) void handleSelectDocument(assigned);
        else setErrorNotice('El documento solicitado no está en tu lista.');
      })
      .catch(() => setDocuments([]))
      .finally(() => setLoadingList(false));
  }, [usuario?.id]);

  const selectedDocId = selectedDoc?.id ?? null;
  // --- Visor del PDF ---
  // Renderiza el PDF seleccionado con las cajas de los campos
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    host.innerHTML = '';
    setPageRects([]);

    if (!docFile || !selectedDocId) return;

    let cancelled = false;
    let settleTimer: number | undefined;
    const mount = document.createElement('div');
    host.appendChild(mount);

    (async () => {
      try {
        await renderPdfPages(docFile, mount, () => cancelled, PDF_SCALE, undefined, () => { if (!cancelled) measurePages(); });
        if (cancelled) return;
        measurePages();
        // Re-cálculo corto de estabilización tras terminar el renderizado
        settleTimer = window.setTimeout(() => { if (!cancelled) measurePages(); }, 150);
      } catch (err) {
        console.error(err);
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(settleTimer);
      mount.remove();
    };
  }, [docFile, selectedDocId, measurePages, setPageRects]);

  // Pide acceso a un documento que el admin revocó
  async function solicitarAcceso(doc: UserDocItem) {
    try {
      await apiFetch(`/api/usuario/documentos/${encodeURIComponent(doc.id)}/solicitar-acceso`, { method: 'POST' });
      const update = (item: UserDocItem) => item.id === doc.id ? { ...item, accesoSolicitado: true } : item;
      setDocuments((prev) => prev.map(update));
      setSelectedDoc((prev) => prev ? update(prev) : prev);
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : 'No se pudo enviar la solicitud.');
    }
  }

  const loadRequestId = useRef(0);
  const fileAbortRef = useRef<AbortController | null>(null);
  // Al salir de la vista (por ejemplo con Atrás) se cancela la descarga del documento en curso.
  useEffect(() => () => fileAbortRef.current?.abort(), []);
  // Abre un documento: descarga el PDF y sus valores guardados
  async function handleSelectDocument(doc: UserDocItem) {
    const requestId = ++loadRequestId.current;
    if (selectedDoc && selectedDoc.id !== doc.id) await flushDraft();
    if (requestId !== loadRequestId.current) return;
    setSelectedDoc(doc);
    setDocFile(null);
    dirtyRef.current = false;
    setSaveStatus('idle');
    setFormValues(doc.valores ?? {});
    setMailSentNotice('');
    setConfirmSend(false);
    setEditModalOpen(false);
    setMissingFields([]);
    setGeneratedUrl('');
    setErrorNotice('');
    setLoadingDocFile(true);

    if (!doc.visto) {
      setDocuments((prev) => prev.map((d) => (d.id === doc.id ? { ...d, visto: true } : d)));
      void sessionFetch(`${API_URL}/api/usuario/documentos/${encodeURIComponent(doc.id)}/visto`, {
        method: 'PATCH',
        headers: authHeaders(),
      });
    }

    fileAbortRef.current?.abort();
    const controller = new AbortController();
    fileAbortRef.current = controller;
    try {
      const fileRes = await sessionFetch(`${API_URL}/api/documentos/${encodeURIComponent(doc.id)}/archivo`, {
        headers: authHeaders(),
        signal: controller.signal,
      });
      if (!fileRes.ok) {
        throw new Error(`No se pudo descargar el documento (${await readServerError(fileRes)}).`);
      }
      const blob = await fileRes.blob();
      const fileName = pdfFileName(doc.fileName || `${doc.name}.${doc.kind || 'pdf'}`);
      if (requestId === loadRequestId.current) setDocFile(new File([blob], fileName, { type: blob.type }));
    } catch (err) {
      if (requestId === loadRequestId.current) setErrorNotice(err instanceof Error ? err.message : 'No se pudo descargar el documento desde el servidor.');
    } finally {
      if (requestId === loadRequestId.current) setLoadingDocFile(false);
    }
  }

  // Campos que el usuario debe llenar
  const activeFields = useMemo(() => {
    if (!selectedDoc) return [];
    const fieldBoxes = selectedDoc.boxes.filter((b) => b.kind === 'field');
    if (fieldBoxes.length === 0) return [];

    return fieldBoxes.map((box) => {
      const same = fieldBoxes.filter((candidate) => (candidate.labelId || candidate.label) === (box.labelId || box.label));
      const label = selectedDoc.labels.find((item) => item.id === box.labelId || item.name === box.label);
      return { id: box.id, name: same.length > 1 ? `${label?.name || box.label} #${boxInstance(box, fieldBoxes)}` : (label?.name || box.label), dataType: box.dataType, dashRule: box.dashRule };
    });
  }, [selectedDoc]);

  // --- Borrador y autoguardado ---
  // Actualiza un valor del formulario y marca cambios pendientes
  function handleInputChange(field: FieldLabel, rawValue: string) {
    if (readOnly) return;
    const formatted = formatFieldValue(rawValue, field.dataType, field.dashRule);
    dirtyRef.current = true;
    setFormValues((prev) => ({ ...prev, [field.id]: formatted }));
  }

  // Guarda el borrador en el backend
  const saveDraft = useCallback(async (docId: string, valores: Record<string, string>) => {
    setSaveStatus('saving');
    try {
      const res = await sessionFetch(
        `${API_URL}/api/usuario/documentos/${encodeURIComponent(docId)}/borrador`,
        {
          method: 'PATCH',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ valores }),
        },
      );
      if (!res.ok) throw new Error();
      setSaveStatus('saved');
      setDocuments((prev) => prev.map((d) => (d.id === docId ? { ...d, valores } : d)));
      return true;
    } catch {
      setSaveStatus('error');
      return false;
    }
  }, []);

  // Fuerza el guardado pendiente antes de enviar o salir
  async function flushDraft() {
    if (selectedDoc && !readOnly && dirtyRef.current) {
      dirtyRef.current = false;
      const ok = await saveDraft(selectedDoc.id, formValues);
      if (!ok) dirtyRef.current = true;
    }
  }

  // Recarga la lista de documentos del usuario
  async function refreshDocuments(opts: { keepSelection?: boolean } = {}) {
    if (!usuario?.id) return;
    const keepSelection = opts.keepSelection ?? true;
    try {
      setRefreshing(true);
      const res = await sessionFetch(`${API_URL}/api/usuario/${usuario.id}/documentos`, { headers: authHeaders(), cache: 'no-store' });
      if (res.ok) {
        const fresh: UserDocItem[] = await res.json();
        setDocuments(fresh);
        if (keepSelection && selectedDoc) {
          const listed = fresh.find((item) => item.id === selectedDoc.id);
          if (listed) {
            const detailRes = await sessionFetch(`${API_URL}/api/documentos/${encodeURIComponent(listed.id)}`, { headers: authHeaders(), cache: 'no-store' });
            const detail = detailRes.ok ? await detailRes.json() as UserDocItem : listed;
            const next = { ...listed, ...detail };
            setSelectedDoc(next);
            setFormValues((current) => ({ ...next.valores, ...current }));
          }
        }
      }
    } catch {
    } finally {
      setRefreshing(false);
    }
  }

  // Autoguarda tras una pausa sin escribir
  useEffect(() => {
    if (!selectedDoc || readOnly || !dirtyRef.current) return;
    const docId = selectedDoc.id;
    const timer = window.setTimeout(() => {
      if (!dirtyRef.current) return;
      dirtyRef.current = false;
      void saveDraft(docId, formValues);
    }, AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [formValues, selectedDoc, readOnly, saveDraft]);

  // Vuelve a la lista guardando el borrador
  async function handleBackToList() {
    try {
      await flushDraft();
    } catch {
    } finally {
      dirtyRef.current = false;
      loadRequestId.current++;
      fileAbortRef.current?.abort();
      setLoadingDocFile(false);
      window.history.replaceState({}, '', '/mis-documentos');
      setSelectedDoc(null);
      setDocFile(null);
      setFormValues({});
      setSaveStatus('idle');
      setErrorNotice('');
      setEditModalOpen(false);
    }
    await refreshDocuments({ keepSelection: false });
  }

  // --- Envío, edición y descarga ---
  // Verifica que los campos obligatorios estén llenos
  function validateRequired(): boolean {
    if (!selectedDoc) return false;
    const missing = activeFields.filter((field) => !resolveBoxValue({ id: field.id, label: field.name, labelId: field.id } as MappedBox, formValues, selectedDoc.labels).trim());
    setMissingFields(missing.map((field) => field.id));
    if (missing.length) setErrorNotice(`Completa los campos requeridos: ${missing.map((field) => field.name).join(', ')}.`);
    return missing.length === 0;
  }

  // Guarda, genera el PDF final, lo envía por correo y bloquea el documento
  async function handleSendEmails(e?: React.FormEvent) {
    e?.preventDefault();
    if (!selectedDoc || !usuario?.id || readOnly) return;
    if (!validateRequired()) { setConfirmSend(false); return; }

    setSendingMail(true);
    setMailSentNotice('');
    setGeneratedUrl('');
    setErrorNotice('');

    try {
      await flushDraft();
      const data = await apiFetch<{ ok: boolean; message: string; archivo_generado_url: string; fecha_completado: string }>(
        `/api/usuario/documentos/${encodeURIComponent(selectedDoc.id)}/finalizar-y-enviar`,
        { method: 'POST', body: JSON.stringify({
            valores: formValues,
          }) },
      );
      setMailSentNotice(data.message);
      setGeneratedUrl(data.archivo_generado_url || '');
      setConfirmSend(false);
      dirtyRef.current = false;
      setSaveStatus('idle');
      const update = (d: UserDocItem): UserDocItem => d.id === selectedDoc.id ? {
        ...d, valores: formValues, completado: true, fecha_completado: data.fecha_completado,
        enviadoEn: data.fecha_completado, bloqueadoPorEnvio: true, solicitudEdicionPendiente: false,
        motivoSolicitudEdicion: null, respuestaAdminEdicion: null,
      } : d;
      setDocuments((prev) => prev.map(update));
      setSelectedDoc((prev) => (prev ? update(prev) : prev));
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : 'No se pudo procesar el envío');
    } finally {
      setSendingMail(false);
    }
  }

  // Solicita al admin permiso para editar un documento ya enviado
  async function handleRequestEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDoc || motivo.trim().length < MIN_MOTIVO) return;
    const docId = selectedDoc.id;
    setSendingRequest(true);
    setRequestError('');
    try {
      await apiFetch(`/api/usuario/documentos/${encodeURIComponent(docId)}/solicitar-edicion`, {
        method: 'POST', body: JSON.stringify({ motivo: motivo.trim() }),
      });
      const update = (d: UserDocItem): UserDocItem => d.id === docId
        ? { ...d, solicitudEdicionPendiente: true, motivoSolicitudEdicion: motivo.trim(), respuestaAdminEdicion: null }
        : d;
      setDocuments((prev) => prev.map(update));
      setSelectedDoc((prev) => (prev ? update(prev) : prev));
      setEditModalOpen(false);
    } catch (err) {
      setRequestError(err instanceof Error ? err.message : 'No se pudo enviar la solicitud.');
    } finally {
      setSendingRequest(false);
    }
  }

  // Descarga el PDF generado del documento
  async function handleDownload(doc: UserDocItem, url = `/api/usuario/documentos/${encodeURIComponent(doc.id)}/descargar`) {
    setDownloadingId(doc.id);
    setErrorNotice('');
    try {
      const blob = await apiFetchBlob(url);
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `${doc.name.replace(/[\\/:*?"<>|]+/g, '').trim() || 'documento'}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : 'No se pudo descargar el PDF.');
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <div className="relative flex min-h-screen w-full flex-col overflow-x-hidden bg-bg-light">
      <TopHeader active="documentos" />

      <main className="min-w-0 flex-1 p-4 md:p-6 lg:p-10">
        {!selectedDoc ? (
          <DocumentList
            documents={documents}
            loadingList={loadingList}
            refreshing={refreshing}
            errorNotice={errorNotice}
            downloadingId={downloadingId}
            onRefresh={() => void refreshDocuments()}
            onOpen={(doc) => void handleSelectDocument(doc)}
            onRequestAccess={(doc) => void solicitarAcceso(doc)}
            onDownload={(doc) => void handleDownload(doc)}
          />
        ) : (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleBackToList()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-[20px] border-none bg-white px-4 py-2 text-xs font-semibold text-main shadow-sm transition-colors hover:bg-card"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Volver a mis documentos
                </button>
                <button type="button" onClick={() => void refreshDocuments()} disabled={refreshing} className="inline-flex cursor-pointer items-center gap-1.5 rounded-[20px] bg-white px-4 py-2 text-xs font-semibold text-primary shadow-sm disabled:opacity-60"><RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />Recargar plantilla</button>
                <div>
                  <h2 className="text-xl font-bold text-main">{selectedDoc.name}</h2>
                  {!readOnly && saveStatus !== 'idle' && (
                    <p
                      className={`text-[11px] font-semibold ${
                        saveStatus === 'error' ? 'text-brand-red' : 'text-muted'
                      }`}
                    >
                      {saveStatus === 'saving'
                        ? 'Guardando cambios…'
                        : saveStatus === 'saved'
                          ? 'Guardado automáticamente'
                          : 'No se pudo guardar el borrador'}
                    </p>
                  )}
                  {selectedDoc.revocadoEnOrigen && (
                    <p className="text-[11px] font-semibold text-brand-red">
                      El administrador retiró este documento: se conserva en solo lectura.
                    </p>
                  )}
                  <p className="text-xs font-medium text-muted">
                    {locked
                      ? 'Documento terminado: se muestra en solo lectura'
                      : 'Completa los campos a la izquierda y observa cómo se llena el documento en vivo'}
                  </p>
                </div>
              </div>
            </div>

            {errorNotice && (
              <p className="mb-4 rounded-[10px] bg-brand-red/10 px-4 py-2 text-xs font-semibold text-brand-red">
                {errorNotice}
              </p>
            )}
            <div className="flex flex-col gap-5 lg:h-[calc(100vh-230px)] lg:flex-row lg:overflow-hidden">
              <aside className="flex w-full shrink-0 flex-col gap-4 lg:h-full lg:w-[390px] lg:overflow-y-auto lg:pr-1">
                <FieldsForm fields={activeFields} values={formValues} missingFields={missingFields} readOnly={readOnly} onChange={handleInputChange} />
                <FinalizePanel
                  doc={selectedDoc}
                  locked={locked}
                  userEmail={usuario?.email || ''}
                  mailSentNotice={mailSentNotice}
                  downloading={downloadingId === selectedDoc.id}
                  sendingMail={sendingMail}
                  onDownload={() => void handleDownload(selectedDoc, generatedUrl || undefined)}
                  onRequestEdit={() => { setMotivo(''); setRequestError(''); setEditModalOpen(true); }}
                  onFinish={() => { setErrorNotice(''); if (validateRequired()) setConfirmSend(true); }}
                />
              </aside>
              <DocumentPreview doc={selectedDoc} loading={loadingDocFile} hostRef={hostRef} pageRects={pageRects} values={formValues} />
            </div>
          </>
        )}
        {editModalOpen && selectedDoc && (
          <EditRequestModal
            documentName={selectedDoc.name}
            motivo={motivo}
            error={requestError}
            sending={sendingRequest}
            onChange={setMotivo}
            onSubmit={(e) => void handleRequestEdit(e)}
            onClose={() => setEditModalOpen(false)}
          />
        )}
        {confirmSend && selectedDoc && (
          <ConfirmSendModal
            userEmail={usuario?.email || ''}
            receiverEmail={correoRecepcion}
            sending={sendingMail}
            onSubmit={(e) => void handleSendEmails(e)}
            onClose={() => setConfirmSend(false)}
          />
        )}
      </main>

      <PageFooter />
    </div>
  );
}
