import re
from account_service import _asignar_email, _asignar_password
from database import get_db
from datetime import datetime, timedelta, timezone
from dependencies import administrador_actual, usuario_actual
from fastapi import Depends, HTTPException, status
from models import ConfiguracionSistema, Documento, Reporte, TicketAyuda, Usuario
from schemas import ActualizarConfiguracionRequest, ActualizarReporteRequest, CrearReporteRequest
from security import verify_password
from serializers import _reporte_json, _utc
from sqlalchemy import case, func
from sqlalchemy.orm import Session
from typing import Optional
from fastapi import APIRouter

router = APIRouter()


# --- Resumen y reportes ---
# Admin: métricas del panel de inicio
@router.get("/api/admin/resumen")
def resumen_admin(db: Session = Depends(get_db), admin: Usuario = Depends(administrador_actual)):
    desde = datetime.now(timezone.utc) - timedelta(days=7)
    desde_naive = desde.replace(tzinfo=None)
    plantillas = db.query(Documento).filter(Documento.template_id.is_(None))
    copias = db.query(Documento).filter(Documento.template_id.isnot(None))
    usuarios = {u.id: u for u in db.query(Usuario).all()}
    actividades = []
    for d in plantillas.order_by(Documento.modified_at.desc()).limit(20).all():
        actividades.append({"id": f"plantilla-{d.id}", "usuario": admin.nombre_completo or "Administrador", "descripcion": f"Editó la plantilla {d.name}",
                            "estado": "Publicado" if d.published else "Borrador", "tono": "green" if d.published else "gray", "fecha": _utc(d.modified_at).isoformat()})
    for d in copias.order_by(Documento.modified_at.desc()).limit(20).all():
        u = usuarios.get(d.assigned_user_id)
        hecho = bool(d.completado or d.enviado_en)
        fecha = d.fecha_completado or d.enviado_en if hecho else d.modified_at
        actividades.append({"id": f"documento-{d.id}", "usuario": u.nombre_completo if u else "Usuario eliminado",
                            "descripcion": f"{'Envió' if hecho else 'Trabajó en'} el documento {d.name}",
                            "estado": "Completado" if hecho else "Borrador", "tono": "green" if hecho else "gray", "fecha": _utc(fecha or d.modified_at).isoformat()})
    etiquetas = {"abierto": "Nuevo", "en_revision": "En revisión", "resuelto": "Resuelto", "cerrado": "Cerrado"}
    for t in db.query(TicketAyuda).order_by(TicketAyuda.fecha_creacion.desc()).limit(20).all():
        u = usuarios.get(t.usuario_id)
        cerrado = t.estado in ("resuelto", "cerrado")
        actividades.append({"id": f"ticket-{t.id}", "usuario": u.nombre_completo if u else (t.nombre_usuario or "Usuario eliminado"), "descripcion": f"Envió el reporte {t.asunto}",
                            "estado": etiquetas.get(t.estado, t.estado), "tono": "green" if cerrado else "red", "fecha": _utc(t.fecha_creacion).isoformat()})
    actividades.sort(key=lambda x: x["fecha"], reverse=True)
    reportes_total, reportes_resueltos, reportes_semana = db.query(
        func.count(TicketAyuda.id),
        func.sum(case((TicketAyuda.estado.in_(["resuelto", "cerrado"]), 1), else_=0)),
        func.sum(case((TicketAyuda.fecha_creacion >= desde_naive, 1), else_=0)),
    ).one()
    reportes_resueltos = reportes_resueltos or 0
    reportes_semana = reportes_semana or 0
    doc_counts = db.query(
        func.sum(case((Documento.template_id.is_(None), 1), else_=0)),
        func.sum(case((Documento.template_id.isnot(None), 1), else_=0)),
        func.sum(case((Documento.template_id.isnot(None) & ((Documento.completado == True) | Documento.enviado_en.isnot(None)), 1), else_=0)),
        func.sum(case((Documento.template_id.isnot(None) & (Documento.modified_at >= desde_naive), 1), else_=0)),
    ).one()
    plantillas_total, copias_total, completados, documentos_semana = (v or 0 for v in doc_counts)
    usuarios_activos = db.query(func.count(Usuario.id)).filter(Usuario.activo == True).scalar() or 0
    return {
        "plantillas_base": plantillas_total,
        "documentos_generados": copias_total,
        "documentos_completados": completados,
        "usuarios_activos": usuarios_activos,
        "reportes_total": reportes_total,
        "reportes_pendientes": reportes_total - reportes_resueltos,
        "reportes_resueltos": reportes_resueltos,
        "semana": {
            "documentos": documentos_semana,
            "reportes": reportes_semana,
        },
        "actividades_recientes": actividades[:8],
    }


# Admin: lista reportes, con filtro de estado opcional
@router.get("/api/admin/reportes")
def listar_reportes(estado: Optional[str] = None, db: Session = Depends(get_db), admin: Usuario = Depends(administrador_actual)):
    q = db.query(Reporte)
    if estado is not None:
        if estado not in ("nuevo", "revision", "resuelto"): raise HTTPException(status_code=422, detail="Estado inválido")
        q = q.filter(Reporte.estado == estado)
    return [_reporte_json(r) for r in q.order_by(Reporte.created_at.desc()).all()]


# Usuario: crea un reporte
@router.post("/api/reportes", status_code=status.HTTP_201_CREATED)
def crear_reporte(payload: CrearReporteRequest, db: Session = Depends(get_db), usuario: Usuario = Depends(usuario_actual)):
    if not payload.titulo.strip() or not payload.descripcion.strip(): raise HTTPException(status_code=400, detail="Título y descripción son obligatorios")
    reporte = Reporte(usuario_id=usuario.id, usuario_nombre=usuario.nombre_completo, titulo=payload.titulo.strip(), descripcion=payload.descripcion.strip(), estado="nuevo")
    db.add(reporte); db.commit(); db.refresh(reporte)
    return _reporte_json(reporte)


# Admin: actualiza el estado de un reporte
@router.patch("/api/admin/reportes/{reporte_id}")
def actualizar_reporte(reporte_id: int, payload: ActualizarReporteRequest, db: Session = Depends(get_db), admin: Usuario = Depends(administrador_actual)):
    if payload.estado not in ("nuevo", "revision", "resuelto"): raise HTTPException(status_code=422, detail="Estado inválido")
    reporte = db.query(Reporte).filter(Reporte.id == reporte_id).first()
    if not reporte: raise HTTPException(status_code=404, detail="Reporte no encontrado")
    reporte.estado = payload.estado; db.commit(); db.refresh(reporte)
    return _reporte_json(reporte)


# --- Configuración del sistema ---
# Admin: lee la configuración
@router.get("/api/admin/configuracion")
def obtener_configuracion(db: Session = Depends(get_db), admin: Usuario = Depends(administrador_actual)):
    config = db.query(ConfiguracionSistema).filter(ConfiguracionSistema.id == 1).first()
    return {"nombre": admin.nombre_completo, "email": admin.email, "correo_soporte": config.correo_soporte, "correo_recepcion_docs": config.correo_recepcion_docs}


# Admin: guarda la configuración
@router.put("/api/admin/configuracion")
def guardar_configuracion(payload: ActualizarConfiguracionRequest, db: Session = Depends(get_db), admin: Usuario = Depends(administrador_actual)):
    if payload.password_nueva is not None:
        if payload.password_actual is None or not verify_password(payload.password_actual, admin.password_hash):
            raise HTTPException(status_code=400, detail="La contraseña actual es incorrecta")
        if len(payload.password_nueva) < 8: raise HTTPException(status_code=400, detail="La contraseña nueva debe tener al menos 8 caracteres")
        _asignar_password(admin, payload.password_nueva)
    if payload.nombre is not None:
        if not payload.nombre.strip(): raise HTTPException(status_code=400, detail="El nombre no puede estar vacío")
        admin.nombre_completo = payload.nombre.strip()
    if payload.email is not None:
        if not payload.email.strip(): raise HTTPException(status_code=400, detail="El correo no puede estar vacío")
        otro = db.query(Usuario).filter(func.lower(func.trim(Usuario.email)) == payload.email.strip().lower(), Usuario.id != admin.id).first()
        if otro: raise HTTPException(status_code=400, detail="El correo ya está registrado")
        _asignar_email(admin, payload.email.strip().lower())
    config = db.query(ConfiguracionSistema).filter(ConfiguracionSistema.id == 1).first()
    if payload.correo_soporte is not None:
        if not payload.correo_soporte.strip(): raise HTTPException(status_code=400, detail="El correo de soporte no puede estar vacío")
        config.correo_soporte = payload.correo_soporte.strip().lower()
    if payload.correo_recepcion_docs is not None:
        correo = payload.correo_recepcion_docs.strip().lower()
        if correo and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", correo): raise HTTPException(status_code=400, detail="El correo de recepción no es válido")
        config.correo_recepcion_docs = correo or None
    db.commit(); db.refresh(admin)
    return {"nombre": admin.nombre_completo, "email": admin.email, "correo_soporte": config.correo_soporte, "correo_recepcion_docs": config.correo_recepcion_docs}
