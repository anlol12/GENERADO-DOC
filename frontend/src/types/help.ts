export type Estado = 'abierto' | 'en_revision' | 'resuelto' | 'cerrado';
export type Prioridad = 'baja' | 'media' | 'alta' | 'urgente';
export type Categoria = 'error_documento' | 'problema_firma' | 'acceso_cuenta' | 'solicitud_plantilla' | 'sugerencia' | 'otro';

export interface Ticket {
  id: number;
  usuario_id: number;
  nombre_usuario: string;
  email_usuario: string;
  categoria: Categoria;
  prioridad: Prioridad;
  documento_relacionado_id: number | null;
  asunto: string;
  descripcion: string;
  captura_base64: string | null;
  estado: Estado;
  respuesta_admin: string | null;
  fecha_creacion: string;
  fecha_actualizacion: string;
}
