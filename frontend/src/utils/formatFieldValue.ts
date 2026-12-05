import type { FieldDataType, DashRule } from '../types/editor';

export function formatFieldValue(raw: string, dataType: FieldDataType, dashRule: DashRule): string {
  if (dataType === 'signature') return raw;

  let clean = raw;
  if (dataType === 'number' || dataType === 'id_card' || dataType === 'phone') {
    clean = clean.replace(/\D/g, '');
  } else if (dataType === 'text') {
    clean = clean.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑüÜ\s]/g, '');
  }
  if (!clean) return '';

  if (dashRule === 'auto_id') {
    const digits = clean.slice(0, 9);
    return digits.length > 8 ? `${digits.slice(0, 8)}-${digits.slice(8)}` : digits;
  }
  if (dashRule === 'auto_phone') {
    const digits = clean.slice(0, 8);
    return digits.length > 4 ? `${digits.slice(0, 4)}-${digits.slice(4)}` : digits;
  }
  return clean;
}

