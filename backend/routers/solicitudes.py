from database import get_db
from datetime import datetime, timezone
from dependencies import administrador_actual, usuario_actual
from document_service import _sincronizar_copia_plantilla
from fastapi import Depends, HTTPException
from models import Documento, Usuario
from schemas import ResolverSolicitudAccesoRequest, ResolverSolicitudEdicionRequest, SolicitarEdicionRequest
from serializers import _utc, serialize_doc
from sqlalchemy.orm import Session
from fastapi import APIRouter

router = APIRouter()


# --- Solicitudes de acceso ---
# Usuario: pide acceso a un documento que le fue revocado
@router.post("/api/usuario/documentos/{doc_id}/solicitar-acceso")
def solicitar_acceso_documento(doc_id: int, db: Session = Depends(get_db), usuario: Usuario = Depends(usuario_actual)):
    copia = db.query(Documento).filter(Documento.id == doc_id).first()
    if not copia:
        raise HTTPException(status_code=404, detail="Documento no encontrado")
    if copia.assigned_user_id != usuario.id:
        raise HTTPException(status_code=403, detail="El documento no pertenece a este usuario")
    if not copia.revocado_en_origen:
        raise HTTPException(status_code=400, detail="El documento no está bloqueado")
    if not copia.acceso_solicitado:
        copia.acceso_solicitado = True
        copia.acceso_solicitado_en = datetime.now(timezone.utc)
        db.commit()
        db.refresh(copia)
    return serialize_doc(copia, db, include_schema=True)


# Admin: lista solicitudes de acceso pendientes
@router.get("/api/admin/solicitudes-acceso")
def listar_solicitudes_acceso(db: Session = Depends(get_db), admin: Usuario = Depends(administrador_actual)):
    rows = db.query(Documento).filter(Documento.acceso_solicitado == True, Documento.revocado_en_origen == True).order_by(Documento.acceso_solicitado_en.desc(), Documento.id.desc()).all()
    resultado = []
    user_ids = {copia.assigned_user_id for copia in rows if copia.assigned_user_id is not None}
    users = {u.id: u for u in db.query(Usuario).filter(Usuario.id.in_(user_ids)).all()} if user_ids else {}
    for copia in rows:
        usuario = users.get(copia.assigned_user_id)
        resultado.append({"doc_id": copia.id, "template_id": copia.template_id, "doc_name": copia.name,
            "usuario_id": copia.assigned_user_id, "usuario_nombre": usuario.nombre_completo if usuario else "Usuario eliminado",
            "usuario_email": usuario.email if usuario else "", "solicitado_en": _utc(copia.acceso_solicitado_en).isoformat()})
    return resultado


# Admin: aprueba o rechaza una solicitud de acceso
@router.patch("/api/admin/solicitudes-acceso/{doc_id}/resolver")
def resolver_solicitud_acceso(doc_id: int, payload: ResolverSolicitudAccesoRequest, db: Session = Depends(get_db), admin: Usuario = Depends(administrador_actual)):
    copia = db.query(Documento).filter(Documento.id == doc_id, Documento.acceso_solicitado == True, Documento.revocado_en_origen == True).first()
    if not copia:
        raise HTTPException(status_code=404, detail="Solicitud pendiente no encontrada")
    if payload.aprobar:
        copia.revocado_en_origen = False
        _sincronizar_copia_plantilla(copia, db)
    copia.acceso_solicitado = False
    copia.acceso_solicitado_en = None
    db.commit()
    db.refresh(copia)
    return serialize_doc(copia, db, include_schema=True)


# --- Solicitudes de edición ---
# Usuario: pide permiso para editar un documento ya enviado
@router.post("/api/usuario/documentos/{doc_id}/solicitar-edicion")
def solicitar_edicion_documento(doc_id: int, payload: SolicitarEdicionRequest, db: Session = Depends(get_db), usuario: Usuario = Depends(usuario_actual)):
    doc = db.query(Documento).filter(Documento.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Documento no encontrado")
    if doc.assigned_user_id != usuario.id:
        raise HTTPException(status_code=403, detail="El documento no pertenece a este usuario")
    if doc.revocado_en_origen or not doc.bloqueado_por_envio:
        raise HTTPException(status_code=400, detail="El documento no está bloqueado por envío")
    motivo = payload.motivo.strip()
    if len(motivo) < 10:
        raise HTTPException(status_code=422, detail="El motivo debe tener al menos 10 caracteres.")
    doc.solicitud_edicion_pendiente = True
    doc.motivo_solicitud_edicion = motivo
    doc.solicitud_edicion_en = datetime.now(timezone.utc)
    doc.respuesta_admin_edicion = None
    db.commit()
    db.refresh(doc)
    return serialize_doc(doc, db, include_schema=True)


# Admin: lista solicitudes de edición pendientes
@router.get("/api/admin/solicitudes-edicion")
def listar_solicitudes_edicion(db: Session = Depends(get_db), admin: Usuario = Depends(administrador_actual)):
    rows = db.query(Documento).filter(Documento.solicitud_edicion_pendiente == True).order_by(Documento.solicitud_edicion_en.desc(), Documento.id.desc()).all()
    user_ids = {d.assigned_user_id for d in rows if d.assigned_user_id is not None}
    users = {u.id: u for u in db.query(Usuario).filter(Usuario.id.in_(user_ids)).all()} if user_ids else {}
    resultado = []
    for d in rows:
        u = users.get(d.assigned_user_id)
        resultado.append({"id": d.id, "doc_name": d.name,
            "usuario_nombre": u.nombre_completo if u else "Usuario eliminado", "usuario_email": u.email if u else "",
            "motivo": d.motivo_solicitud_edicion or "", "solicitado_en": _utc(d.solicitud_edicion_en).isoformat()})
    return resultado


# Admin: aprueba (desbloquea) o rechaza una solicitud de edición
@router.patch("/api/admin/solicitudes-edicion/{doc_id}/resolver")
def resolver_solicitud_edicion(doc_id: int, payload: ResolverSolicitudEdicionRequest, db: Session = Depends(get_db), admin: Usuario = Depends(administrador_actual)):
    doc = db.query(Documento).filter(Documento.id == doc_id, Documento.solicitud_edicion_pendiente == True).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Solicitud pendiente no encontrada")
    doc.solicitud_edicion_pendiente = False
    if payload.aprobar:
        doc.bloqueado_por_envio = False
        doc.respuesta_admin_edicion = "Aprobado"
    else:
        doc.bloqueado_por_envio = True
        doc.respuesta_admin_edicion = (payload.comentario_admin or "").strip() or "Rechazado"
    db.commit()
    db.refresh(doc)
    return serialize_doc(doc, db, include_schema=True)
