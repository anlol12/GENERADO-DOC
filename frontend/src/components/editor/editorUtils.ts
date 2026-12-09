import { renderPdfPages } from '../../utils/renderPdfPages';
import type { PageRect } from '../../hooks/usePageRects';
import type { BoxKind, FieldDataType, DashRule, FieldLabel, DetectedFontInfo, MappedBox } from '../../types/editor';

export const BOX_DEFAULTS: Record<BoxKind, { w_pct: number; h_pct: number; font_max: number }> = {
  field: { w_pct: 25, h_pct: 3, font_max: 14 },
  patch: { w_pct: 30, h_pct: 3.5, font_max: 16 },
};

export const SIGNATURE_DEFAULTS = { w_pct: 26, h_pct: 8, font_max: 14 };
export const MIN_FONT = 6;
const measurementCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
export const PDF_SCALE = 1.5;

export const SIGNATURE_LABEL: FieldLabel = {
  id: 'firma',
  name: 'Firma',
  dataType: 'signature',
  dashRule: 'none',
  isSystem: true,
};

export const DEFAULT_LABELS: FieldLabel[] = [
  { id: 'nombre', name: 'Nombre', dataType: 'text', dashRule: 'none' },
  SIGNATURE_LABEL,
  { id: 'dui', name: 'DUI', dataType: 'id_card', dashRule: 'auto_id' },
  { id: 'telefono', name: 'Teléfono', dataType: 'phone', dashRule: 'auto_phone' },
];

export const DATA_TYPE_LABELS: Record<FieldDataType, string> = {
  any: 'Texto y números',
  text: 'Solo texto',
  number: 'Solo números',
  id_card: 'DUI / Identificación',
  phone: 'Teléfono',
  signature: 'Firma (Cursor / Imagen)',
};

export const DASH_RULE_LABELS: Record<DashRule, string> = {
  none: 'Sin guion',
  auto_id: 'Guion para DUI (00000000-0)',
  auto_phone: 'Guion para Teléfono (0000-0000)',
};

export const inputClass =
  'w-full rounded-[10px] bg-bg-light px-3 py-2 text-sm text-main outline-none focus:ring-2 focus:ring-primary/40';

export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
export const roundPct = (v: number): number => Math.round(v * 100) / 100;

export function normalizeBox(b: MappedBox): MappedBox {
  const w = clamp(b.w_pct, 1, 100);
  const h = clamp(b.h_pct, 0.5, 100);
  return {
    ...b,
    w_pct: roundPct(w),
    h_pct: roundPct(h),
    x_pct: roundPct(clamp(b.x_pct, 0, 100 - w)),
    y_pct: roundPct(clamp(b.y_pct, 0, 100 - h)),
    font_max: Math.round(clamp(b.font_max, MIN_FONT, 96)),
  };
}

const boxKey = (b: MappedBox): string => b.labelId || b.label;

/** Asigna a cada casilla de campo un número 1..n dentro de su etiqueta, respetando el que ya tenía (y el orden del arreglo si no tenía). */
export function renumberInstances(boxes: MappedBox[]): MappedBox[] {
  const assigned = new Map<string, number>();
  const groups = new Map<string, MappedBox[]>();
  for (const b of boxes) {
    if (b.kind !== 'field') continue;
    groups.set(boxKey(b), [...(groups.get(boxKey(b)) ?? []), b]);
  }
  for (const group of groups.values()) {
    [...group]
      .sort((a, b) => (a.instance ?? Infinity) - (b.instance ?? Infinity))
      .forEach((b, i) => assigned.set(b.id, i + 1));
  }
  return boxes.map((b) => (assigned.has(b.id) && b.instance !== assigned.get(b.id) ? { ...b, instance: assigned.get(b.id) } : b));
}

/** Número estable de una casilla; si el documento es antiguo y no lo trae, se usa su posición entre las de su etiqueta. */
export function boxInstance(box: MappedBox, boxes: MappedBox[]): number {
  const group = boxes.filter((b) => b.kind === 'field' && boxKey(b) === boxKey(box));
  const stable = group.every((b) => Number.isInteger(b.instance) && (b.instance as number) > 0)
    && new Set(group.map((b) => b.instance)).size === group.length;
  return stable ? (box.instance as number) : group.findIndex((b) => b.id === box.id) + 1;
}

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

export function fitBoxToFont(
  box: MappedBox,
  textSample: string,
  pageWidthPx: number,
  pageHeightPx: number,
): { w_pct: number; h_pct: number } {
  if (box.dataType === 'signature' || pageWidthPx <= 0 || pageHeightPx <= 0) {
    return { w_pct: box.w_pct, h_pct: box.h_pct };
  }

  const fontSize = Math.max(MIN_FONT, box.font_max);
  const family = box.fontFamily || 'sans-serif';
  const content = (textSample || box.label || 'Texto').trim();

  let textWidthPx = content.length * (fontSize * 0.6);
  if (typeof document !== 'undefined') {
    const ctx = measurementCanvas?.getContext('2d');
    if (ctx) {
      ctx.font = `600 ${fontSize}px ${family}`;
      textWidthPx = ctx.measureText(content).width;
    }
  }

  const targetWidthPx = textWidthPx + 18;
  const targetHeightPx = Math.ceil(fontSize * 1.45) + 4;

  const neededWPct = roundPct(clamp((targetWidthPx / pageWidthPx) * 100, 4, 100 - box.x_pct));
  const neededHPct = roundPct(clamp((targetHeightPx / pageHeightPx) * 100, 1.5, 100 - box.y_pct));

  return {
    w_pct: Math.max(box.w_pct, neededWPct),
    h_pct: neededHPct,
  };
}

export function adaptBoxDimensions(
  box: MappedBox,
  pageRects: PageRect[],
  liveValues: Record<string, string>,
): MappedBox {
  const rect = pageRects.find((r) => r.page === box.page) ?? pageRects[0];
  if (!rect || box.dataType === 'signature') return normalizeBox(box);

  const sample =
    box.kind === 'patch' ? box.text || 'Texto corregido' : liveValues[box.id] || box.label;

  const fitted = fitBoxToFont(box, sample, rect.width, rect.height);
  return normalizeBox({ ...box, w_pct: fitted.w_pct, h_pct: fitted.h_pct });
}

export function aggregateFonts(
  rawList: Array<{ fontFamily: string; sizePt: number; sizePx: number }>,
): DetectedFontInfo[] {
  const map = new Map<string, DetectedFontInfo>();
  for (const item of rawList) {
    const cleanFamily = item.fontFamily.replace(/['"]/g, '').split(',')[0].trim() || 'Sans-serif';
    const pt = Math.round(item.sizePt * 10) / 10;
    const px = Math.round(item.sizePx);
    if (pt <= 0) continue;
    const key = `${cleanFamily}__${pt}`;
    const existing = map.get(key);
    if (existing) existing.occurrences += 1;
    else map.set(key, { fontFamily: cleanFamily, sizePt: pt, sizePx: px, occurrences: 1 });
  }
  return Array.from(map.values()).sort((a, b) => b.occurrences - a.occurrences);
}

export async function collectPdfFonts(file: File, mount: HTMLElement, isCancelled: () => boolean): Promise<DetectedFontInfo[]> {
  const collectedFonts: Array<{ fontFamily: string; sizePt: number; sizePx: number }> = [];
  await renderPdfPages(file, mount, isCancelled, PDF_SCALE, async (page) => {
    try {
      const textContent = await page.getTextContent();
      const styles = textContent.styles as Record<string, { fontFamily?: string }>;
      for (const item of textContent.items) {
        if ('str' in item && item.str.trim().length > 0) {
          const scaleY = Math.hypot(item.transform[2], item.transform[3]);
          const scaleX = Math.hypot(item.transform[0], item.transform[1]);
          const sizePt = scaleY || scaleX || 12;
          collectedFonts.push({ fontFamily: styles[item.fontName]?.fontFamily || item.fontName || 'Helvetica', sizePt, sizePx: sizePt * PDF_SCALE });
        }
      }
    } catch {  }
  });
  return aggregateFonts(collectedFonts);
}
