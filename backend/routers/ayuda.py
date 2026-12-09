from core import email_service, logger
from database import get_db
from datetime import datetime, timezone
from dependencies import administrador_actual, usuario_actual
from fastapi import Depends, HTTPException
from models import ConfiguracionSistema, Documento, TicketAyuda, Usuario
from schemas import ActualizarTicketRequest, CrearTicketRequest
from sqlalchemy.orm import Session
from typing import Optional
from fastapi import APIRouter

router = APIRouter()


TICKET_CATEGORIAS = {"error_documento", "problema_firma", "acceso_cuenta", "solicitud_plantilla", "sugerencia", "otro"}


TICKET_PRIORIDADES = {"baja", "media", "alta", "urgente"}


TICKET_ESTADOS = {"abierto", "en_revision", "resuelto", "cerrado"}


# --- Tickets de ayuda ---
# Serializa un ticket para el frontend
def _ticket_json(ticket: TicketAyuda) -> dict:
    def iso(value):
        if value is None: return None
        if value.tzinfo is None: value = value.replace(tzinfo=timezone.utc)
        return value.isoformat()
    return {"id": ticket.id, "usuario_id": ticket.usuario_id, "nombre_usuario": ticket.nombre_usuario,
            "email_usuario": ticket.email_usuario, "categoria": ticket.categoria, "prioridad": ticket.prioridad,
            "documento_relacionado_id": ticket.documento_relacionado_id, "asunto": ticket.asunto,
            "descripcion": ticket.descripcion, "captura_base64": ticket.captura_base64, "estado": ticket.estado,
            "respuesta_admin": ticket.respuesta_admin, "fecha_creacion": iso(ticket.fecha_creacion),
            "fecha_actualizacion": iso(ticket.fecha_actualizacion)}


# El usuario crea un ticket de ayuda
@router.post("/api/ayuda/tickets", status_code=201)
def crear_ticket_ayuda(payload: CrearTicketRequest, db: Session = Depends(get_db), usuario: Usuario = Depends(usuario_actual)):
    if payload.categoria not in TICKET_CATEGORIAS or payload.prioridad not in TICKET_PRIORIDADES:
        raise HTTPException(status_code=400, detail="Categoría o prioridad inválida.")
    if payload.captura_base64 and (not payload.captura_base64.startswith("data:image/") or len(payload.captura_base64) > 7 * 1024 * 1024):
        raise HTTPException(status_code=422, detail="La captura debe ser una imagen de hasta 5 MB.")
    if payload.documento_relacionado_id is not None:
        relacionado = db.query(Documento).filter(Documento.id == payload.documento_relacionado_id).first()
        if not relacionado or (relacionado.assigned_user_id != usuario.id and not relacionado.published):
            raise HTTPException(status_code=400, detail="El documento relacionado no est\u00e1 disponible para este usuario.")
    ticket = TicketAyuda(usuario_id=usuario.id, nombre_usuario=usuario.nombre_completo, email_usuario=usuario.email,
        categoria=payload.categoria, prioridad=payload.prioridad, documento_relacionado_id=payload.documento_relacionado_id,
        asunto=payload.asunto.strip(), descripcion=payload.descripcion, captura_base64=payload.captura_base64)
    db.add(ticket); db.commit(); db.refresh(ticket)
    admin_user = db.query(Usuario).filter(Usuario.rol == "admin").first()
    config = db.query(ConfiguracionSistema).filter(ConfiguracionSistema.id == 1).first()
    recipient = (config.correo_soporte if config and config.correo_soporte else None) or email_service.admin_email or (admin_user.email if admin_user else None)
    try:
        from email_service import escape_html
        safe_subject = f"Nuevo ticket de ayuda: {ticket.asunto}".replace("\r", " ").replace("\n", " ")
        safe_body = f"<html><body><h2>Nuevo ticket</h2><p><b>Usuario:</b> {escape_html(ticket.nombre_usuario)} ({escape_html(ticket.email_usuario)})</p><p><b>Categor\u00eda:</b> {escape_html(ticket.categoria)}</p><p><b>Prioridad:</b> {escape_html(ticket.prioridad)}</p><p>{escape_html(ticket.descripcion)}</p></body></html>"
        if recipient:
            email_service.send_email(recipient, safe_subject, safe_body)
    except Exception:
        logger.exception("Fallo SMTP al notificar ticket")
    return _ticket_json(ticket)


# Lista los tickets de un usuario
@router.get("/api/ayuda/tickets/usuario/{usuario_id}")
def listar_tickets_usuario(usuario_id: int, db: Session = Depends(get_db), usuario: Usuario = Depends(usuario_actual)):
    if usuario.id != usuario_id and usuario.rol != "admin": raise HTTPException(status_code=403, detail="No tiene permiso para consultar estos tickets.")
    return [_ticket_json(t) for t in db.query(TicketAyuda).filter(TicketAyuda.usuario_id == usuario_id).order_by(TicketAyuda.fecha_creacion.desc()).all()]


# Admin: lista tickets filtrando por estado y prioridad
@router.get("/api/admin/ayuda/tickets")
def listar_tickets_admin(estado: Optional[str] = None, prioridad: Optional[str] = None, db: Session = Depends(get_db), admin: Usuario = Depends(administrador_actual)):
    q = db.query(TicketAyuda)
    if estado:
        if estado not in TICKET_ESTADOS: raise HTTPException(status_code=400, detail="Estado inválido.")
        q = q.filter(TicketAyuda.estado == estado)
    if prioridad:
        if prioridad not in TICKET_PRIORIDADES: raise HTTPException(status_code=400, detail="Prioridad inválida.")
        q = q.filter(TicketAyuda.prioridad == prioridad)
    return [_ticket_json(t) for t in q.order_by(TicketAyuda.fecha_creacion.desc()).all()]


# Admin: cambia estado, prioridad o respuesta de un ticket
@router.patch("/api/admin/ayuda/tickets/{ticket_id}")
def actualizar_ticket_admin(ticket_id: int, payload: ActualizarTicketRequest, db: Session = Depends(get_db), admin: Usuario = Depends(administrador_actual)):
    ticket = db.query(TicketAyuda).filter(TicketAyuda.id == ticket_id).first()
    if not ticket: raise HTTPException(status_code=404, detail="Ticket no encontrado.")
    if payload.estado is not None:
        if payload.estado not in TICKET_ESTADOS: raise HTTPException(status_code=400, detail="Estado inválido.")
        ticket.estado = payload.estado
    if payload.respuesta_admin is not None: ticket.respuesta_admin = payload.respuesta_admin
    ticket.fecha_actualizacion = datetime.now(timezone.utc)
    db.commit(); db.refresh(ticket)
    if payload.respuesta_admin or ticket.estado == "resuelto":
        try:
            from email_service import escape_html
            asunto = f"Actualizaci\u00f3n de tu ticket: {ticket.asunto}".replace("\r", " ").replace("\n", " ")
            cuerpo = f"<html><body><h2>Actualizaci\u00f3n de ticket</h2><p>Estado: {escape_html(ticket.estado)}</p><p>{escape_html(ticket.respuesta_admin or '')}</p></body></html>"
            email_service.send_email(ticket.email_usuario, asunto, cuerpo)
        except Exception:
            logger.exception("Fallo SMTP al actualizar ticket")
    return _ticket_json(ticket)
