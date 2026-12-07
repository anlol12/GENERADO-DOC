import json
from datetime import datetime, timezone
from models import Documento, Reporte, Usuario
from sqlalchemy.orm import Session

def _utc(f):
    f = f or datetime.now(timezone.utc)
    return f.replace(tzinfo=timezone.utc) if f.tzinfo is None else f


def _reporte_json(reporte: Reporte) -> dict:
    fecha = _utc(reporte.created_at) if reporte.created_at else None
    return {"id": reporte.id, "usuario_id": reporte.usuario_id, "usuario_nombre": reporte.usuario_nombre,
            "titulo": reporte.titulo, "descripcion": reporte.descripcion, "estado": reporte.estado,
            "created_at": fecha.isoformat() if fecha else datetime.now(timezone.utc).isoformat()}




def serialize_doc(doc: Documento, db: Session, include_schema: bool = False, users_by_id: dict | None = None, requester: Usuario | None = None) -> dict:
    redact = requester is not None and requester.rol != "admin" and doc.assigned_user_id != requester.id
    assigned_user_name = None
    if doc.assigned_user_id:
        u = users_by_id.get(doc.assigned_user_id) if users_by_id is not None else db.query(Usuario).filter(Usuario.id == doc.assigned_user_id).first()
        if u:
            assigned_user_name = u.nombre_completo

    iso_date = (
        doc.modified_at.replace(tzinfo=timezone.utc).isoformat()
        if doc.modified_at
        else datetime.now(timezone.utc).isoformat()
    )

    payload = {
        "id": str(doc.id),
        "name": doc.name,
        "fileName": doc.file_name,
        "kind": doc.kind,
        "modifiedAt": iso_date,
        "published": doc.published,
        "assignedUserId": None if redact else doc.assigned_user_id,
        "assignedUserName": None if redact else assigned_user_name,
        "templateId": doc.template_id,
        "revocadoEnOrigen": bool(doc.revocado_en_origen),
        "accesoSolicitado": bool(doc.acceso_solicitado),
        "enviado": doc.enviado_en is not None,
        "completado": bool(doc.completado),
        "fecha_completado": doc.fecha_completado.replace(tzinfo=timezone.utc).isoformat() if doc.fecha_completado and doc.fecha_completado.tzinfo is None else (doc.fecha_completado.isoformat() if doc.fecha_completado else None),
        "bloqueadoPorEnvio": bool(doc.bloqueado_por_envio),
        "solicitudEdicionPendiente": bool(doc.solicitud_edicion_pendiente),
        "motivoSolicitudEdicion": None if redact else doc.motivo_solicitud_edicion,
        "respuestaAdminEdicion": None if redact else doc.respuesta_admin_edicion,
        "enviadoEn": _utc(doc.enviado_en).isoformat() if doc.enviado_en else None,
    }

    if include_schema:
        payload["labels"] = json.loads(doc.labels_json or "[]")
        payload["boxes"] = json.loads(doc.boxes_json or "[]")
        payload["detectedFonts"] = json.loads(doc.detected_fonts_json or "[]")
        payload["valores"] = {} if redact else json.loads(doc.valores_json or "{}")

    return payload
from sqlalchemy.orm import Session
