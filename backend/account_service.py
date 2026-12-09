import threading
from core import email_service, logger
from datetime import datetime, timezone
from models import Usuario
from security import hash_password, verify_password
from sqlalchemy.orm import Session


# Datos públicos del usuario que se devuelven al frontend
def _usuario_json(usuario: Usuario) -> dict:
    return {"id": usuario.id, "nombre_completo": usuario.nombre_completo, "email": usuario.email,
            "rol": usuario.rol, "activo": bool(usuario.activo)}


PATRON_CORREO = r"[^@\s]+@[^@\s]+\.[^@\s]+"


# Asigna la nueva contraseña y reinicia la fecha de vigencia si realmente cambió
def _asignar_password(usuario: Usuario, nueva: str) -> None:
    if not verify_password(nueva, usuario.password_hash):
        usuario.password_actualizada_en = datetime.now(timezone.utc)
    usuario.password_hash = hash_password(nueva)


# Cambia el correo y arrastra el de notificación si eran el mismo
def _asignar_email(usuario: Usuario, nuevo: str) -> None:
    if usuario.correo_notificacion == usuario.email:
        usuario.correo_notificacion = nuevo
    usuario.email = nuevo


AVISO_VIGENCIA_PASSWORD = (
    "Importante: Por políticas de seguridad, tu contraseña tiene una vigencia de 6 meses (180 días). "
    "Al cumplirse este período, el sistema te solicitará cambiarla para seguir accediendo."
)


AVISO_PASSWORD_VENCIDA = (
    "Han transcurrido 6 meses desde la última actualización de tu contraseña. Por seguridad, tu clave "
    "temporal/actual ha expirado y debes establecer una nueva contraseña al iniciar sesión en la plataforma."
)


# Envía el aviso de contraseña vencida (los fallos SMTP solo se registran)
def _avisar_password_vencida(destinatario: str) -> None:
    try:
        email_service.send_email(destinatario, "Aviso de seguridad: Tu contraseña de 6 meses ha vencido",
            f"<html><body><h2>Tu contraseña ha vencido</h2><p>{AVISO_PASSWORD_VENCIDA}</p></body></html>",
            text=AVISO_PASSWORD_VENCIDA)
    except Exception:
        logger.exception("Fallo SMTP al avisar contraseña vencida")


# Evita que dos peticiones dejen al sistema sin administradores activos
_lock_administradores = threading.Lock()


# Cantidad de administradores activos
def _admins_activos(db: Session) -> int:
    return db.query(Usuario).filter(Usuario.rol == "admin", Usuario.activo == True).count()


# Envía las credenciales iniciales al usuario nuevo; False si no hay SMTP o falla
def _enviar_invitacion(destino: str, nombre: str, email: str, password: str) -> bool:
    if not email_service.host:
        return False
    try:
        from email_service import escape_html
        return bool(email_service.send_email(destino, "Invitación al Generador de Documentos",
            f"<html><body><h2>Hola, {escape_html(nombre)}</h2><p>Se creó tu cuenta. Estas son tus credenciales iniciales:</p>"
            f"<p><b>Correo de acceso:</b> {escape_html(email)}<br><b>Contraseña:</b> {escape_html(password)}</p>"
            "<p style=\"border-left:4px solid #e61e25;background:#f4f5f7;padding:12px\">"
            f"<strong>{AVISO_VIGENCIA_PASSWORD}</strong></p></body></html>",
            text=f"Hola, {nombre}\n\nSe creó tu cuenta. Estas son tus credenciales iniciales:\n"
                 f"Correo de acceso: {email}\nContraseña: {password}\n\n{AVISO_VIGENCIA_PASSWORD}"))
    except Exception:
        logger.exception("Fallo SMTP al enviar la invitación")
        return False
