import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Check, Copy, Eye, FileUp, LayoutGrid, LogOut, Pencil, Plus, RotateCcw, Save, Trash2, Type, X } from 'lucide-react';
import DashboardLayout from '../components/DashboardLayout';
import { addDocument, loadDocumentForEditor, saveDocumentTemplate } from '../store/documentStore';
import { SignaturePad } from '../components/SignaturePad';
import { MappedBoxItem } from '../components/editor/MappedBoxItem';
import { NumField } from '../components/editor/NumField';
import { BOX_DEFAULTS, SIGNATURE_DEFAULTS, SIGNATURE_LABEL, DEFAULT_LABELS, DATA_TYPE_LABELS, DASH_RULE_LABELS, inputClass, clamp, normalizeBox, uid, adaptBoxDimensions, collectPdfFonts, boxInstance, renumberInstances } from '../components/editor/editorUtils';
import { formatFieldValue } from '../utils/formatFieldValue';
import { isPdf, isSupportedUpload, UNSUPPORTED_FORMAT, UPLOAD_ACCEPT } from '../utils/pdf';
import { usePageRects } from '../hooks/usePageRects';
import type { BoxKind, FieldDataType, DashRule, FieldLabel, DetectedFontInfo, MappedBox } from '../types/editor';

/** Reordena `labels` según la primera aparición de cada etiqueta entre las casillas colocadas; las no colocadas conservan su sitio. */
function syncLabelOrder(labels: FieldLabel[], boxes: MappedBox[]): FieldLabel[] {
  const order: FieldLabel[] = [];
  // Editor de plantillas (admin): carga un PDF, coloca cajas y etiquetas sobre él y guarda el mapeo en el servidor
  for (const box of boxes) {
    if (box.kind !== 'field') continue;
    const label = labels.find((l) => l.id === box.labelId || l.name === box.label);
    if (label && !order.includes(label)) order.push(label);
  }
  let next = 0;
  return labels.map((l) => (order.includes(l) ? order[next++] : l));
}

export default function AdminEditor() {
  const [docId, setDocId] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get('doc'),
  );
  const [loadingDoc, setLoadingDoc] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [docName, setDocName] = useState('');
  const [isEditingName, setIsEditingName] = useState(false);
  const [tempDocName, setTempDocName] = useState('');

  const [detectedFonts, setDetectedFonts] = useState<DetectedFontInfo[]>([]);
  const [labels, setLabels] = useState<FieldLabel[]>(DEFAULT_LABELS);
  const [activeLabelId, setActiveLabelId] = useState<string | null>(DEFAULT_LABELS[0].id);

  const [newLabel, setNewLabel] = useState('');
  const [newDataType, setNewDataType] = useState<FieldDataType>('any');
  const [newDashRule, setNewDashRule] = useState<DashRule>('none');

  const [editMode, setEditMode] = useState(true);
  const [viewMode, setViewMode] = useState<'design' | 'live'>('design');
  const [boxKind, setBoxKind] = useState<BoxKind>('field');
  const [boxes, setBoxes] = useState<MappedBox[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [liveValues, setLiveValues] = useState<Record<string, string>>({});
  const [isDirty, setIsDirty] = useState(false);

  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [copied, setCopied] = useState(false);

  const hostRef = useRef<HTMLDivElement>(null);
  const [renderStatus, setRenderStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [renderError, setRenderError] = useState('');
  const { pageRects, setPageRects, measurePages } = usePageRects(hostRef);
  const editorStateRef = useRef({ pageRects, liveValues });
  useLayoutEffect(() => {
    editorStateRef.current = { pageRects, liveValues };
  }, [pageRects, liveValues]);

  // --- Estado del editor y render del PDF ---
  // Avisa al cerrar la pestaña si hay cambios sin guardar
  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  // Renderiza las páginas del PDF en el contenedor y mide sus rectángulos
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    host.innerHTML = '';
    setPageRects([]);

    if (!file) {
      setRenderStatus('idle');
      setDetectedFonts([]);
      return;
    }

    if (!isPdf(file)) {
      setRenderStatus('error');
      setRenderError(UNSUPPORTED_FORMAT);
      return;
    }

    let cancelled = false;
    const mount = document.createElement('div');
    host.appendChild(mount);
    setRenderStatus('loading');
    setRenderError('');

    (async () => {
      try {
        const fonts = await collectPdfFonts(file, mount, () => cancelled);
        if (cancelled) return;
        setDetectedFonts(fonts);
        setRenderStatus('ready');
        measurePages();
      } catch (err) {
        if (cancelled) return;
        console.error(err);
        setRenderStatus('error');
        setRenderError('No se pudo renderizar el documento.');
      }
    })();

    return () => {
      cancelled = true;
      mount.remove();
    };
  }, [file, measurePages, setPageRects]);

  // Carga la plantilla indicada en la URL (?doc=ID) y su archivo, cancelable
  useEffect(() => {
    const idFromUrl = new URLSearchParams(window.location.search).get('doc');
    if (!idFromUrl) return;

    let cancelled = false;
    const controller = new AbortController();
    setLoadingDoc(true);
    loadDocumentForEditor(idFromUrl, controller.signal)
      .then((res) => {
        if (cancelled) return;
        if (!res) {
          setNotice('No se pudo cargar el documento desde el servidor.');
          return;
        }
        setDocId(res.doc.id);
        setDocName(res.doc.name);
        setFile(res.file);
        if (Array.isArray(res.doc.labels) && res.doc.labels.length > 0) {
          setLabels(res.doc.labels);
          setActiveLabelId(res.doc.labels[0].id);
        }
        if (Array.isArray(res.doc.boxes) && res.doc.boxes.length > 0) {
          setBoxes(
            renumberInstances(
              res.doc.boxes.map((b: MappedBox) =>
                normalizeBox({
                  ...b,
                  id: b.id || uid(),
                  text: b.text || '',
                }),
              ),
            ),
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDoc(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  const selected =boxes.find((b) => b.id === selectedId) ?? null;
  // Cajas a mostrar; en vista previa se ajustan al texto de ejemplo
  const displayBoxes = useMemo(() => {
    if (viewMode !== 'live') return boxes;
    return boxes.map((box) => (box.kind === 'field' ? adaptBoxDimensions(box, pageRects, liveValues) : box));
  }, [boxes, viewMode, liveValues, pageRects]);
  const activeLabel = labels.find((l) => l.id === activeLabelId) ?? null;
  const hasSignatureLabel = labels.some((l) => l.id === 'firma' || l.dataType === 'signature');

  // Etiquetas que ya tienen una caja colocada
  const placedLabels = useMemo(() => {
    const fieldBoxes = boxes.filter((b) => b.kind === 'field');
    if (fieldBoxes.length === 0) return [];
    const usedIds = new Set(fieldBoxes.map((b) => b.labelId || b.label));
    return labels.filter((l) => usedIds.has(l.id) || usedIds.has(l.name));
  }, [boxes, labels]);

  // --- Archivo, guardado y salida ---
  // Sube un PDF nuevo y crea la plantilla
  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!isSupportedUpload(f)) {
      setNotice(UNSUPPORTED_FORMAT);
      return;
    }
    setNotice('');
    const converting = !isPdf(f);
    if (converting) setLoadingDoc(true);
    try {
      const created = await addDocument(f, f.name);
      // Un .docx lo convierte el servidor: el editor trabaja con el PDF resultante.
      let editorFile = f;
      if (converting) {
        const converted = await loadDocumentForEditor(created.id);
        if (!converted) throw new Error('No se pudo cargar el documento convertido.');
        editorFile = converted.file;
      }
      setDocId(created.id);
      const url = new URL(window.location.href);
      url.searchParams.set('doc', created.id);
      window.history.replaceState({}, '', url);
      setFile(editorFile);
      setDocName(created.name);
      setIsEditingName(false);
      setBoxes([]);
      setSelectedId(null);
      setLiveValues({});
      setIsDirty(false);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Error al subir archivo');
    } finally {
      if (converting) setLoadingDoc(false);
    }
  }

  // Sale del documento (confirma si hay cambios sin guardar)
  function handleExitDocument() {
    if (isDirty && !window.confirm('Hay cambios sin guardar. ¿Deseas salir sin guardar?')) return;
    window.history.pushState({}, '', '/admin/documentos');
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.scrollTo(0, 0);
  }

  // Guarda nombre, etiquetas, cajas y fuentes en el backend
  async function handleSaveTemplate() {
    if (!file) return;
    setSaving(true);
    setNotice('');
    try {
      let targetId = docId;
      if (!targetId) {
        const created = await addDocument(file, docName || file.name);
        targetId = created.id;
        setDocId(targetId);
        const url = new URL(window.location.href);
        url.searchParams.set('doc', targetId);
        window.history.replaceState({}, '', url);
      }

      await saveDocumentTemplate(targetId, {
        name: docName || file.name,
        labels,
        boxes,
        detected_fonts: detectedFonts,
      });

      setIsDirty(false);

      setSavedToast(true);
      window.setTimeout(() => setSavedToast(false), 2000);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Error al guardar en el servidor');
    } finally {
      setSaving(false);
    }
  }

  // Edición del nombre del documento
  function startEditingName() {
    setTempDocName(docName);
    setIsEditingName(true);
  }

  function commitDocName() {
    const trimmed = tempDocName.trim();
    if (trimmed && trimmed !== docName) {
      setDocName(trimmed);
      setIsDirty(true);
    }
    setIsEditingName(false);
  }

  // Restaura la etiqueta de firma por defecto
  function restoreSignatureLabel() {
    if (hasSignatureLabel) return;
    setLabels((prev) => [prev[0], SIGNATURE_LABEL, ...prev.slice(1)]);
    setActiveLabelId(SIGNATURE_LABEL.id);
    setBoxKind('field');
    setIsDirty(true);
  }

  // --- Etiquetas ---
  // Agrega una etiqueta nueva
  function addLabel() {
    const name = newLabel.trim();
    if (!name) return;
    const label: FieldLabel = {
      id: uid(),
      name,
      dataType: newDataType,
      dashRule: newDashRule,
    };
    setLabels((prev) => [...prev, label]);
    setActiveLabelId(label.id);
    setBoxKind('field');
    setNewLabel('');
    setNewDataType('any');
    setNewDashRule('none');
    setIsDirty(true);
  }

  // Actualiza la configuración de una etiqueta (tipo, formato, fuente)
  function updateLabelConfig(id: string, changes: Partial<FieldLabel>) {
    setIsDirty(true);
    setLabels((prev) =>
      prev.map((l) => {
        if (l.id !== id) return l;
        const updated = { ...l, ...changes };
        setLiveValues((vals) =>
          vals[id]
            ? { ...vals, [id]: formatFieldValue(vals[id], updated.dataType, updated.dashRule) }
            : vals,
        );
        return updated;
      }),
    );
    setBoxes((prev) =>
      prev.map((b) =>
        b.labelId === id
          ? {
              ...b,
              label: changes.name ?? b.label,
              dataType: changes.dataType ?? b.dataType,
              dashRule: changes.dashRule ?? b.dashRule,
            }
          : b,
      ),
    );
  }

  // Elimina una etiqueta y sus cajas
  function removeLabel(id: string) {
    if (id === 'firma') return;
    const removedLabel = labels.find((label) => label.id === id);
    const associatedBoxes = boxes.filter(
      (box) => box.kind === 'field' && (box.labelId === id || box.label === removedLabel?.name),
    );
    if (associatedBoxes.length > 0 && !window.confirm(`Esta etiqueta tiene ${associatedBoxes.length} caja(s). ¿Deseas eliminar la etiqueta y sus cajas?`)) return;
    setLabels((prev) => prev.filter((l) => l.id !== id));
    setBoxes((prev) => prev.filter((box) => !associatedBoxes.some((associated) => associated.id === box.id)));
    if (selectedId && associatedBoxes.some((box) => box.id === selectedId)) setSelectedId(null);
    setIsDirty(true);
    if (activeLabelId === id) setActiveLabelId(null);
    setLiveValues((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  }

  // Aplica el formato al valor de prueba en la vista previa
  function handleLiveInputChange(box: MappedBox, rawInput: string) {
    const formatted = formatFieldValue(rawInput, box.dataType, box.dashRule);
    setLiveValues((prev) => ({ ...prev, [box.id]: formatted }));

  }

  // --- Cajas sobre el PDF ---
  // Coloca una caja o firma en las coordenadas de la página
  function placeBox(page: number, x: number, y: number) {
    if (boxKind === 'field' && !activeLabel) {
      setNotice('Selecciona o crea una etiqueta antes de colocar una caja.');
      return;
    }
    setNotice('');
    const isSig = boxKind === 'field' && activeLabel?.dataType === 'signature';
    const d = isSig ? SIGNATURE_DEFAULTS : BOX_DEFAULTS[boxKind];
    const defaultDetectedFont = detectedFonts[0];

    const rawBox: MappedBox = {
      id: uid(),
      kind: boxKind,
      labelId: boxKind === 'field' ? activeLabel?.id : undefined,
      label: boxKind === 'patch' ? 'Parche' : (activeLabel as FieldLabel).name,
      dataType: boxKind === 'field' && activeLabel ? activeLabel.dataType : 'any',
      dashRule: boxKind === 'field' && activeLabel ? activeLabel.dashRule : 'none',
      fontFamily: defaultDetectedFont?.fontFamily,
      page,
      x_pct: clamp(x, 0, 100 - d.w_pct),
      y_pct: clamp(y - d.h_pct / 2, 0, 100 - d.h_pct),
      w_pct: d.w_pct,
      h_pct: d.h_pct,
      font_max: defaultDetectedFont ? defaultDetectedFont.sizePx : d.font_max,
      text: '',
    };
    if (rawBox.kind === 'field') {
      const sameLabel = boxes.filter((b) => b.kind === 'field' && (b.labelId || b.label) === (rawBox.labelId || rawBox.label));
      rawBox.instance = Math.max(0, ...sameLabel.map((b) => b.instance ?? 0)) + 1;
    }

    const box = adaptBoxDimensions(rawBox, pageRects, liveValues);
    setBoxes((prev) => [...prev, box]);
    setIsDirty(true);
    setSelectedId(box.id);
  }

  // Actualiza posición, tamaño o estilo de una caja
  const updateBox = useCallback((id: string, changes: Partial<MappedBox>) => {
    setIsDirty(true);
    setBoxes((prev) =>
      prev.map((b) => {
        if (b.id !== id) return b;
        const merged = { ...b, ...changes };
        const fontChanged = changes.font_max !== undefined || changes.fontFamily !== undefined;
        if (!fontChanged) return normalizeBox(merged);
        const { pageRects: rects, liveValues: values } = editorStateRef.current;
        return adaptBoxDimensions(merged, rects, values);
      }),
    );
  }, []);

  // Elimina una caja
  const deleteBox = useCallback((id: string) => {
    setIsDirty(true);
    setBoxes((prev) => {
      const target = prev.find((b) => b.id === id);
      const next = prev.filter((b) => b.id !== id);
      if (target && target.kind === 'field') {
        const keyId = target.labelId;
        const keyName = target.label;
        const stillExists = next.some(
          (b) => b.kind === 'field' && ((keyId && b.labelId === keyId) || b.label === keyName),
        );
        if (!stillExists) {
          setLiveValues((vals) => {
            const copy = { ...vals };
            if (keyId) delete copy[keyId];
            if (keyName) delete copy[keyName];
            return copy;
          });
        }
        setLiveValues((vals) => {
          const copy = { ...vals };
          delete copy[id];
          return copy;
        });
      }
      return renumberInstances(next);
    });
    setSelectedId((cur) => (cur === id ? null : cur));
  }, []);

  // Cambia el orden de un campo y sincroniza las etiquetas
  function moveFieldBox(id: string, direction: -1 | 1) {
    const fieldIdx = boxes.flatMap((b, i) => (b.kind === 'field' ? [i] : []));
    const pos = fieldIdx.findIndex((i) => boxes[i].id === id);
    const target = pos + direction;
    if (pos < 0 || target < 0 || target >= fieldIdx.length) return;
    const nextBoxes = [...boxes];
    [nextBoxes[fieldIdx[pos]], nextBoxes[fieldIdx[target]]] = [nextBoxes[fieldIdx[target]], nextBoxes[fieldIdx[pos]]];
    setBoxes(nextBoxes);
    setLabels((prev) => syncLabelOrder(prev, nextBoxes));
    setIsDirty(true);
  }

  // --- Exportación JSON ---
  // Datos del mapeo que se guardan en el backend
  const exportData = useMemo(
    () => ({
      document: { name: docName, type: file ? isPdf(file) : null },
      detected_fonts: detectedFonts,
      labels,
      boxes: boxes.map((b) => ({
        id: b.id,
        kind: b.kind,
        labelId: b.labelId,
        label: b.label,
        dataType: b.dataType,
        dashRule: b.dashRule,
        fontFamily: b.fontFamily,
        page: b.page,
        x_pct: b.x_pct,
        y_pct: b.y_pct,
        w_pct: b.w_pct,
        h_pct: b.h_pct,
        font_max: b.font_max,
        ...(b.kind === 'patch' ? { text: b.text } : {}),
      })),
    }),
    [boxes, file, docName, labels, detectedFonts],
  );
  const json = useMemo(() => JSON.stringify(exportData, null, 2), [exportData]);

  // Copia el JSON al portapapeles
  async function copyJson() {
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setNotice('No se pudo copiar al portapapeles.');
    }
  }

  const canPlace = editMode && viewMode === 'design';

  return (
    <DashboardLayout active="documentos">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-bold leading-tight text-main">Editor de plantillas</h1>
          <p className="text-xs font-semibold text-muted">
            Mapea las etiquetas en el documento y guarda los cambios en el servidor
          </p>
        </div>

        {file && (
          <div className="flex flex-wrap rounded-[20px] bg-white p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setViewMode('design')}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-[16px] border-none px-4 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === 'design'
                  ? 'bg-primary text-white'
                  : 'bg-transparent text-main hover:bg-bg-light'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Mapeo y Etiquetas
            </button>
            <button
              type="button"
              onClick={() => setViewMode('live')}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-[16px] border-none px-4 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === 'live'
                  ? 'bg-primary text-white'
                  : 'bg-transparent text-main hover:bg-bg-light'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              Vista Previa Limpia
            </button>
          </div>
        )}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-[15px] bg-white p-3.5 shadow-sm">
        {loadingDoc ? (
          <span className="text-xs font-semibold text-primary">
            Cargando documento desde el servidor…
          </span>
        ) : !file ? (
          <>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-[20px] bg-primary px-5 py-2 text-xs font-semibold text-white transition-colors duration-200 hover:bg-primary-dark">
              <FileUp className="h-4 w-4" strokeWidth={2} />
              Subir documento
              <input
                type="file"
                accept={UPLOAD_ACCEPT}
                onChange={handleFile}
                className="hidden"
              />
            </label>
            <span className="text-xs font-medium text-muted">Ningún archivo seleccionado</span>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveTemplate}
              className="inline-flex cursor-pointer items-center gap-2 rounded-[20px] border-none bg-primary px-4 py-2 text-xs font-semibold text-white transition-colors duration-200 hover:bg-primary-dark disabled:opacity-60"
            >
              {savedToast ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
              {saving ? 'Guardando…' : savedToast ? 'Guardado' : 'Guardar'}
            </button>

            <button
              type="button"
              onClick={handleExitDocument}
              className="inline-flex cursor-pointer items-center gap-2 rounded-[20px] border-none bg-brand-red px-4 py-2 text-xs font-semibold text-white transition-opacity duration-200 hover:opacity-90"
            >
              <LogOut className="h-4 w-4" />
              Salir
            </button>

            <div className="ml-2 flex items-center gap-2 border-l border-card pl-3">
              {isEditingName ? (
                <input
                  type="text"
                  autoFocus
                  value={tempDocName}
                  onChange={(e) => setTempDocName(e.target.value)}
                  onBlur={commitDocName}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitDocName();
                    if (e.key === 'Escape') setIsEditingName(false);
                  }}
                  className="w-full sm:w-[260px] rounded-[8px] bg-bg-light px-2.5 py-1 text-xs font-semibold text-main outline-none ring-2 ring-primary"
                />
              ) : (
                <div
                  onDoubleClick={startEditingName}
                  title="Haz doble clic para cambiar el nombre del documento"
                  className="group flex cursor-pointer items-center gap-1.5 rounded-[8px] px-2 py-1 hover:bg-bg-light"
                >
                  <span className="max-w-[260px] truncate text-xs font-semibold text-main">
                    {docName}
                  </span>
                  <Pencil className="h-3 w-3 text-muted opacity-60 group-hover:opacity-100" />
                  <span className="text-[10px] text-muted">(doble clic para renombrar)</span>
                </div>
              )}
            </div>
          </>
        )}

        {file && viewMode === 'design' && (
          <div className="ml-auto flex flex-wrap items-center gap-3">
            <div className="flex rounded-[20px] bg-bg-light p-1">
              {(
                [
                  ['field', 'Campo'],
                  ['patch', 'Parche / Blanqueo de texto'],
                ] as const
              ).map(([kind, text]) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => setBoxKind(kind)}
                  className={`cursor-pointer rounded-[16px] border-none px-4 py-1.5 text-xs font-semibold transition-colors duration-200 ${
                    boxKind === kind
                      ? kind === 'patch'
                        ? 'bg-brand-red text-white'
                        : 'bg-primary text-white'
                      : 'bg-transparent text-main hover:bg-card'
                  }`}
                >
                  {text}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setEditMode((v) => !v)}
              className={`cursor-pointer rounded-[20px] border-none px-4 py-2 text-xs font-semibold transition-colors duration-200 ${
                editMode
                  ? 'bg-primary text-white hover:bg-primary-dark'
                  : 'bg-card text-main hover:bg-card-hover'
              }`}
            >
              Modo edición: {editMode ? 'ON' : 'OFF'}
            </button>
          </div>
        )}
      </div>

      {notice && <p className="mb-3 text-xs font-semibold text-brand-red">{notice}</p>}

      <div className="flex flex-col gap-5 lg:h-[calc(100vh-215px)] lg:flex-row lg:overflow-hidden">
        <aside className="flex w-full shrink-0 flex-col gap-4 lg:h-full lg:w-[375px] lg:overflow-y-auto lg:pr-1">
          <section className="rounded-[15px] bg-white p-4 shadow-sm">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-bold text-main">Formulario en tiempo real</h3>
              <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[10px] font-semibold text-primary">
                {placedLabels.length} activas
              </span>
            </div>
            <p className="mb-3 text-[10px] text-muted">Los datos que escribas aquí son solo una vista previa de prueba.</p>

            {placedLabels.length === 0 ? (
              <p className="rounded-[10px] bg-bg-light p-3 text-xs text-muted">
                Coloca una etiqueta sobre el documento para que aparezca aquí y puedas probarla en vivo.
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {boxes.filter((box) => box.kind === 'field').map((box, fieldIndex, fieldBoxes) => {
                  const lbl = labels.find((item) => item.id === box.labelId) ?? { id: box.labelId || box.id, name: box.label, dataType: box.dataType, dashRule: box.dashRule };
                  const sameLabelBoxes = boxes.filter((item) => item.kind === 'field' && (item.labelId || item.label) === (box.labelId || box.label));
                  const fieldName = sameLabelBoxes.length > 1 ? `${lbl.name} #${boxInstance(box, boxes)}` : lbl.name;
                  return (
                  <div
                    key={box.id}
                    className="flex flex-col gap-1 rounded-[10px] border border-card/80 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-main">{fieldName}</label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          title="Subir esta casilla"
                          aria-label={`Subir ${fieldName}`}
                          disabled={fieldIndex === 0}
                          onClick={() => moveFieldBox(box.id, -1)}
                          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border-none bg-bg-light text-xs font-bold text-primary hover:bg-card disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          title="Bajar esta casilla"
                          aria-label={`Bajar ${fieldName}`}
                          disabled={fieldIndex === fieldBoxes.length - 1}
                          onClick={() => moveFieldBox(box.id, 1)}
                          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border-none bg-bg-light text-xs font-bold text-primary hover:bg-card disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteBox(box.id)}
                          className="inline-flex cursor-pointer items-center gap-1 border-none bg-transparent p-0 text-[10px] font-semibold text-brand-red hover:underline"
                        >
                          <Trash2 className="h-3 w-3" />
                          Quitar campo
                        </button>
                      </div>
                    </div>

                    {lbl.dataType === 'signature' ? (
                      <SignaturePad
                        value={liveValues[box.id] ?? ''}
                        onChange={(dataUrl) => handleLiveInputChange(box, dataUrl)}
                      />
                    ) : (
                      <>
                        <input
                          type="text"
                          value={liveValues[box.id] ?? ''}
                          onChange={(e) => handleLiveInputChange(box, e.target.value)}
                          placeholder={
                            lbl.dashRule === 'auto_id'
                              ? 'Ej: 01234567-8'
                              : lbl.dashRule === 'auto_phone'
                                ? 'Ej: 7777-8888'
                                : `Ingresa ${fieldName.toLowerCase()}…`
                          }
                          className={inputClass}
                        />
                        <div className="flex flex-wrap gap-1.5 text-[10px] text-muted">
                          <span>{DATA_TYPE_LABELS[lbl.dataType]}</span>
                          {lbl.dashRule !== 'none' && (
                            <span className="font-semibold text-primary">
                              · {DASH_RULE_LABELS[lbl.dashRule]}
                            </span>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );})}
              </div>
            )}
          </section>

          {file && (
            <section className="rounded-[15px] bg-white p-4 shadow-sm">
              <div className="mb-2 flex items-center gap-2">
                <Type className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-bold text-main">Fuentes detectadas en el documento</h3>
              </div>
              {detectedFonts.length === 0 ? (
                <p className="text-xs text-muted">
                  No se detectó texto seleccionable (puede ser un documento escaneado).
                </p>
              ) : (
                <>
                  <p className="mb-2.5 text-[11px] text-muted">
                    Haz clic en una fuente para aplicar su tamaño exacto y adaptar la caja seleccionada:
                  </p>
                  <div className="flex max-h-[160px] flex-col gap-1.5 overflow-y-auto pr-1">
                    {detectedFonts.map((f, idx) => (
                      <button
                        key={`${f.fontFamily}-${f.sizePt}-${idx}`}
                        type="button"
                        onClick={() => {
                          if (!selected) {
                            setNotice('Selecciona primero una caja en el documento para aplicarle esta fuente.');
                            return;
                          }
                          setNotice('');
                          updateBox(selected.id, {
                            fontFamily: f.fontFamily,
                            font_max: f.sizePx,
                          });
                        }}
                        className="flex cursor-pointer items-center justify-between rounded-[8px] border border-transparent bg-bg-light px-3 py-1.5 text-left text-xs transition-colors hover:border-primary/40 hover:bg-primary/5"
                      >
                        <span
                          className="truncate font-semibold text-main"
                          style={{ fontFamily: f.fontFamily }}
                        >
                          {f.fontFamily}
                        </span>
                        <span className="ml-2 shrink-0 rounded bg-white px-2 py-0.5 text-[11px] font-bold text-primary">
                          {f.sizePt} pt ({f.sizePx} px)
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}

          <section className="rounded-[15px] bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-main">Etiquetas</h3>
              {!hasSignatureLabel && (
                <button
                  type="button"
                  onClick={restoreSignatureLabel}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-[12px] border-none bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary/20"
                >
                  <RotateCcw className="h-3 w-3" />
                  Restaurar Firma
                </button>
              )}
            </div>

            <div className="mb-3 flex flex-wrap gap-2">
              {labels.map((l) => {
                const isProtected = l.id === 'firma' || l.isSystem;
                return (
                  <span
                    key={l.id}
                    className={`inline-flex items-center gap-1 rounded-[20px] py-1 pl-3 ${
                      isProtected ? 'pr-3' : 'pr-2'
                    } text-xs font-semibold transition-colors duration-200 ${
                      l.id === activeLabelId && boxKind === 'field'
                        ? 'bg-primary text-white'
                        : 'bg-bg-light text-main hover:bg-card'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveLabelId(l.id);
                        setBoxKind('field');
                      }}
                      className="cursor-pointer border-none bg-transparent p-0 text-inherit"
                    >
                      {l.name}
                    </button>
                    {!isProtected && (
                      <button
                        type="button"
                        aria-label={`Quitar ${l.name}`}
                        onClick={() => removeLabel(l.id)}
                        className="flex cursor-pointer items-center border-none bg-transparent p-0 text-inherit opacity-70 hover:opacity-100"
                      >
                        <X className="h-3 w-3" strokeWidth={2.5} />
                      </button>
                    )}
                  </span>
                );
              })}
            </div>

            {activeLabel && activeLabel.dataType !== 'signature' && (
              <div className="mb-4 rounded-[12px] bg-bg-light p-3">
                <p className="mb-2 text-[11px] font-bold text-primary">
                  Reglas de «{activeLabel.name}»
                </p>
                <div className="grid grid-cols-1 gap-2">
                  <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted">
                    Tipo de dato
                    <select
                      value={activeLabel.dataType}
                      onChange={(e) =>
                        updateLabelConfig(activeLabel.id, {
                          dataType: e.target.value as FieldDataType,
                        })
                      }
                      className="rounded-[8px] bg-white px-2.5 py-1.5 text-xs text-main outline-none"
                    >
                      {Object.entries(DATA_TYPE_LABELS)
                        .filter(([k]) => k !== 'signature')
                        .map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted">
                    Formato de guion
                    <select
                      value={activeLabel.dashRule}
                      onChange={(e) =>
                        updateLabelConfig(activeLabel.id, {
                          dashRule: e.target.value as DashRule,
                        })
                      }
                      className="rounded-[8px] bg-white px-2.5 py-1.5 text-xs text-main outline-none"
                    >
                      {Object.entries(DASH_RULE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2 border-t border-card pt-3">
              <span className="text-[11px] font-semibold text-muted">Nueva etiqueta personalizada</span>
              <input
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addLabel()}
                placeholder="Ej: Dirección, NIT, Cargo…"
                className={inputClass}
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newDataType}
                  onChange={(e) => setNewDataType(e.target.value as FieldDataType)}
                  className="rounded-[10px] bg-bg-light px-2.5 py-2 text-xs text-main outline-none"
                >
                  {Object.entries(DATA_TYPE_LABELS)
                    .filter(([k]) => k !== 'signature')
                    .map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                </select>

                <select
                  value={newDashRule}
                  onChange={(e) => setNewDashRule(e.target.value as DashRule)}
                  className="rounded-[10px] bg-bg-light px-2.5 py-2 text-xs text-main outline-none"
                >
                  {Object.entries(DASH_RULE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={addLabel}
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border-none bg-primary px-3 py-2 text-xs font-semibold text-white transition-colors duration-200 hover:bg-primary-dark"
              >
                <Plus className="h-4 w-4" strokeWidth={2.5} />
                Agregar etiqueta
              </button>
            </div>
          </section>

          {viewMode === 'design' && (
            <section className="rounded-[15px] bg-white p-4 shadow-sm">
              <h3 className="mb-3 text-sm font-bold text-main">Caja seleccionada</h3>
              {selected ? (
                <div className="flex flex-col gap-3">
                  <p className="text-xs font-semibold text-muted">
                    {selected.kind === 'patch' ? 'Parche / Blanqueo' : selected.label} · página{' '}
                    {selected.page}
                  </p>

                  <div className="grid grid-cols-2 gap-3">
                    <NumField
                      label="X (%)"
                      step={0.1}
                      value={selected.x_pct}
                      onChange={(v) => updateBox(selected.id, { x_pct: v })}
                    />
                    <NumField
                      label="Y (%)"
                      step={0.1}
                      value={selected.y_pct}
                      onChange={(v) => updateBox(selected.id, { y_pct: v })}
                    />
                    <NumField
                      label="Ancho (%)"
                      step={0.1}
                      value={selected.w_pct}
                      onChange={(v) => updateBox(selected.id, { w_pct: v })}
                    />
                    <NumField
                      label="Alto (%)"
                      step={0.1}
                      value={selected.h_pct}
                      onChange={(v) => updateBox(selected.id, { h_pct: v })}
                    />
                  </div>

                  {selected.dataType !== 'signature' && (
                    <div className="grid grid-cols-2 gap-3">
                      <NumField
                        label="Fuente máxima (px)"
                        step={1}
                        value={selected.font_max}
                        onChange={(v) => updateBox(selected.id, { font_max: v })}
                      />
                      <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted">
                        Tipografía
                        <input
                          type="text"
                          value={selected.fontFamily ?? ''}
                          onChange={(e) => updateBox(selected.id, { fontFamily: e.target.value })}
                          placeholder="Ej: Arial, Times…"
                          className={inputClass}
                        />
                      </label>
                    </div>
                  )}

                  {selected.kind === 'patch' && (
                    <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted">
                      Texto corregido
                      <textarea
                        rows={2}
                        value={selected.text}
                        onChange={(e) => updateBox(selected.id, { text: e.target.value })}
                        className={`${inputClass} resize-none`}
                      />
                    </label>
                  )}

                  <button
                    type="button"
                    onClick={() => deleteBox(selected.id)}
                    className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-[20px] border-none bg-brand-red px-4 py-2 text-xs font-semibold text-white transition-opacity duration-200 hover:opacity-90"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={2} />
                    Eliminar caja
                  </button>
                </div>
              ) : (
                <p className="text-xs text-muted">Haz clic en una caja para editar sus valores.</p>
              )}
            </section>
          )}

          <section className="rounded-[15px] bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-main">
                Vista previa JSON{' '}
                <span className="text-xs font-medium text-muted">({boxes.length})</span>
              </h3>
              <button
                type="button"
                onClick={copyJson}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[20px] border-none bg-card px-3 py-1.5 text-[11px] font-semibold text-main transition-colors duration-200 hover:bg-card-hover"
              >
                <Copy className="h-3.5 w-3.5" strokeWidth={2} />
                {copied ? 'Copiado' : 'Copiar'}
              </button>
            </div>
            <pre className="max-h-[200px] overflow-auto rounded-[10px] bg-bg-light p-3 text-[11px] leading-snug text-main">
              {json}
            </pre>
          </section>
        </aside>

        <div className="min-h-[500px] min-w-0 flex-1 overflow-x-auto rounded-[15px] bg-card p-3 sm:p-5 lg:h-full lg:overflow-y-auto">
          {editMode && file && viewMode === 'design' && (
            <p className="mb-3 text-xs text-muted">
              {boxKind === 'field'
                ? `Haz clic en el documento para ubicar «${activeLabel?.name ?? '—'}».`
                : 'Haz clic sobre el texto a corregir para colocar un parche blanco.'}{' '}
              Presiona <strong>Guardar</strong> para registrar las modificaciones en el servidor.
            </p>
          )}

          <div className="relative w-full">
            {renderStatus === 'idle' && (
              <div className="flex h-[360px] flex-col items-center justify-center gap-3 rounded-[15px] border-2 border-dashed border-card-hover text-muted">
                <FileUp className="h-10 w-10" strokeWidth={1.5} />
                <p className="text-sm font-medium">Sube un PDF o Word (.docx) para empezar</p>
              </div>
            )}
            {renderStatus === 'loading' && (
              <p className="py-10 text-center text-sm font-semibold text-muted">
                Cargando documento…
              </p>
            )}
            {renderStatus === 'error' && (
              <p className="py-10 text-center text-sm font-semibold text-brand-red">{renderError}</p>
            )}

            <div
              ref={hostRef}
              className={canPlace ? 'pointer-events-none select-none' : undefined}
            />

            <div className="pointer-events-none absolute inset-0 z-20">
              {pageRects.map((rect) => (
                <div
                  key={rect.page}
                  className={`absolute ${
                    canPlace ? 'pointer-events-auto cursor-crosshair select-none' : 'pointer-events-none'
                  }`}
                  onMouseDown={(e) => {
                    if (canPlace && e.target === e.currentTarget) e.preventDefault();
                  }}
                  style={{
                    left: rect.left,
                    top: rect.top,
                    width: rect.width,
                    height: rect.height,
                  }}
                  onClick={(e) => {
                    if (e.target !== e.currentTarget || !canPlace) return;
                    const b = e.currentTarget.getBoundingClientRect();
                    placeBox(
                      rect.page,
                      ((e.clientX - b.left) / b.width) * 100,
                      ((e.clientY - b.top) / b.height) * 100,
                    );
                  }}
                >
                  {boxes
                    .filter((b) => b.page === rect.page)
                    .map((box) => {
                      const key = box.id;
                      const displayBox = displayBoxes.find((item) => item.id === key) ?? box;
                      return (
                        <MappedBoxItem
                          key={box.id}
                          box={displayBox}
                          rect={rect}
                          selected={box.id === selectedId}
                          editMode={editMode}
                          previewMode={viewMode === 'live'}
                          liveValue={liveValues[key] ?? ''}
                          onSelect={setSelectedId}
                          onChange={updateBox}
                          onDelete={deleteBox}
                        />
                      );
                    })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
