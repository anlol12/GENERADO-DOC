import type { FieldLabel, MappedBox } from '../../types/editor';

export interface UserDocItem {
  id: string;
  name: string;
  fileName: string;
  kind: 'pdf';
  modifiedAt: string;
  published: boolean;
  assignedUserId: number | null;
  visto: boolean;
  correoRecepcion: string;
  labels: FieldLabel[];
  boxes: MappedBox[];
  valores?: Record<string, string>;
  revocadoEnOrigen?: boolean;
  accesoSolicitado?: boolean;
  enviado?: boolean;
  completado?: boolean;
  fecha_completado?: string | null;
  bloqueadoPorEnvio?: boolean;
  solicitudEdicionPendiente?: boolean;
  motivoSolicitudEdicion?: string | null;
  respuestaAdminEdicion?: string | null;
  enviadoEn?: string | null;
}
