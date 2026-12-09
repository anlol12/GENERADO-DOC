export type BoxKind = 'field' | 'patch';
export type FieldDataType = 'any' | 'text' | 'number' | 'id_card' | 'phone' | 'signature';
export type DashRule = 'none' | 'auto_id' | 'auto_phone';

export interface FieldLabel {
  id: string;
  name: string;
  dataType: FieldDataType;
  dashRule: DashRule;
  isSystem?: boolean;
}

export interface DetectedFontInfo {
  fontFamily: string;
  sizePt: number;
  sizePx: number;
  occurrences: number;
}

export interface MappedBox {
  id: string;
  kind: BoxKind;
  labelId?: string;
  label: string;
  dataType: FieldDataType;
  dashRule: DashRule;
  fontFamily?: string;
  page: number;
  x_pct: number;
  y_pct: number;
  w_pct: number;
  h_pct: number;
  font_max: number;
  text: string;
  /** Número estable entre las casillas que comparten etiqueta (Nombre #1, #2…); no cambia al reordenar. */
  instance?: number;
}

