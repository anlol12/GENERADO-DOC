export interface LoginResponse {
  access_token: string;
  requiere_cambio_password?: boolean;
  usuario: { rol: string; [key: string]: unknown };
}

export const CONNECTION_ERROR = 'No se pudo conectar con el servidor. Verifica que el backend está activo.';

export const FIELD_CLASS = 'w-full rounded-lg border border-[#ddd] bg-[#f9f9f9] px-[15px] py-3 text-sm outline-none focus:border-primary';
