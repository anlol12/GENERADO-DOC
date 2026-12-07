import { relativeTime } from '../../utils/relativeTime';
import type { FieldLabel, MappedBox } from '../../types/editor';
import type { UserDocItem } from './types';

export const MIN_MOTIVO = 10;

export const isFinished = (doc: UserDocItem) => !!(doc.bloqueadoPorEnvio || doc.enviadoEn);

export const hasValues = (doc: UserDocItem) => Object.values(doc.valores ?? {}).some((v) => String(v).trim());

export function docSubtitle(doc: UserDocItem): string {
  if (doc.revocadoEnOrigen) return 'Bloqueado';
  if (doc.solicitudEdicionPendiente) return 'Solicitud en revisión';
  if (!doc.bloqueadoPorEnvio && doc.respuestaAdminEdicion === 'Aprobado') return 'Reabierto para edición';
  if (doc.enviadoEn) return `Generado ${relativeTime(doc.enviadoEn, 'spanish')}`;
  if (doc.bloqueadoPorEnvio) return 'Bloqueado';
  if (!hasValues(doc)) return 'Pendiente de llenar';
  return `Editado ${relativeTime(doc.modifiedAt, 'spanish')}`;
}

export function resolveBoxValue(box: MappedBox, values: Record<string, string>, labels: FieldLabel[]): string {
  if (box.id && values[box.id] !== undefined && values[box.id] !== '') return values[box.id];
  const norm = (box.label || '').trim().toLowerCase();
  const defined = labels.find((l) => l.id === box.labelId || l.name.trim().toLowerCase() === norm);
  const keys = [box.labelId, defined?.id, box.label, norm].filter((k): k is string => !!k);
  for (const k of keys) {
    if (values[k] !== undefined && values[k] !== '') return values[k];
  }
  return '';
}
