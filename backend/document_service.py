import json
from fastapi import HTTPException
from models import ConfiguracionSistema, Documento, Usuario
from serializers import _utc
from sqlalchemy.orm import Session


MENSAJE_BLOQUEADO = "Este documento ya fue terminado y está bloqueado. Solicita permiso al administrador para volver a modificarlo."


# Quita el bloqueo por envío y cualquier solicitud de edición pendiente
def _limpiar_bloqueo(doc: Documento) -> None:
    doc.bloqueado_por_envio = False
    doc.solicitud_edicion_pendiente = False
    doc.motivo_solicitud_edicion = None
    doc.solicitud_edicion_en = None
    doc.respuesta_admin_edicion = None


# 403 si el usuario no es admin, ni dueño del documento, ni es público
def _autorizar_acceso_documento(doc: Documento, usuario: Usuario) -> None:
    if usuario.rol != "admin" and doc.assigned_user_id != usuario.id and not doc.published:
        raise HTTPException(status_code=403, detail="No tiene permiso para acceder a este documento")


# Actualiza la copia del usuario con los cambios de su plantilla si aún no se completó
def _sincronizar_copia_plantilla(doc: Documento, db: Session, commit: bool = True) -> bool:
    if not doc.template_id or doc.completado or doc.enviado_en is not None:
        return False
    plantilla = db.query(Documento).filter(
        Documento.id == doc.template_id, Documento.template_id.is_(None)
    ).first()
    if not plantilla:
        return False
    changed = any((getattr(doc, field) or "") != (getattr(plantilla, field) or "") for field in (
        "labels_json", "boxes_json", "detected_fonts_json", "name", "file_name", "stored_path", "kind"
    ))
    if not changed:
        return False
    doc.labels_json = plantilla.labels_json
    doc.boxes_json = plantilla.boxes_json
    doc.detected_fonts_json = plantilla.detected_fonts_json
    doc.name = plantilla.name
    doc.file_name = plantilla.file_name
    doc.stored_path = plantilla.stored_path
    doc.kind = plantilla.kind
    db.add(doc)
    if commit:
        db.commit()
        db.refresh(doc)
    return True


# True si el documento ya se envió o tiene algún campo con valor
def _tiene_trabajo(doc: Documento) -> bool:
    if doc.enviado_en is not None:
        return True
    try:
        valores = json.loads(doc.valores_json or "{}")
    except json.JSONDecodeError:
        valores = {}
    return any(str(v).strip() for v in valores.values()) if isinstance(valores, dict) else False


# Copias del usuario derivadas de una plantilla
def _copias_de_plantilla(db: Session, plantilla: Documento, usuario_id: int) -> list:
    return (
        db.query(Documento)
        .filter(
            Documento.assigned_user_id == usuario_id,
            Documento.id != plantilla.id,
            (Documento.template_id == plantilla.id) | (Documento.stored_path == plantilla.stored_path),
        )
        .order_by(Documento.id)
        .all()
    )


# Elige la copia más avanzada (enviada, con trabajo, vigente, más reciente)
def _mejor_copia(copias: list) -> Documento:
    return max(copias, key=lambda c: (bool(c.completado or c.enviado_en), _tiene_trabajo(c), not c.revocado_en_origen,
                                      _utc(c.modified_at).timestamp(), c.id))


# Fusiona copias duplicadas en la ganadora, conservando valores y solicitudes de acceso
def _consolidar_copias(db: Session, copias: list) -> Documento:
    ganadora = _mejor_copia(copias)
    for extra in copias:
        if extra.id == ganadora.id:
            continue
        try:
            v_g = json.loads(ganadora.valores_json or "{}"); v_e = json.loads(extra.valores_json or "{}")
        except json.JSONDecodeError:
            v_g, v_e = {}, {}
        if not ganadora.bloqueado_por_envio and isinstance(v_g, dict) and isinstance(v_e, dict):
            for k, v in v_e.items():
                if not str(v_g.get(k, "")).strip() and str(v).strip():
                    v_g[k] = v
            ganadora.valores_json = json.dumps(v_g, ensure_ascii=False)
        if extra.acceso_solicitado and ganadora.revocado_en_origen and not ganadora.acceso_solicitado:
            ganadora.acceso_solicitado = True
            ganadora.acceso_solicitado_en = extra.acceso_solicitado_en
        db.delete(extra)
    return ganadora


# Deja una sola copia por documento y desasigna las plantillas maestras del usuario
def _documentos_unicos_usuario(db: Session, docs: list) -> list:
    grupos: dict = {}
    for d in docs:
        grupos.setdefault(d.stored_path, []).append(d)
    resultado, cambio = [], False
    for grupo in grupos.values():
        ids_maestras = {d.template_id for d in grupo if d.template_id}
        maestras = [d for d in grupo if d.template_id is None and d.id in ids_maestras]
        copias = [d for d in grupo if d not in maestras]
        for m in maestras:
            m.assigned_user_id = None; cambio = True
        if len(copias) > 1:
            copias = [_consolidar_copias(db, copias)]; cambio = True
        resultado.extend(copias or [])
    if cambio:
        db.commit()
    return resultado


# Correo que recibe los documentos terminados: el configurado o el del admin principal
def _correo_recepcion_documentos(db: Session) -> str:
    config = db.query(ConfiguracionSistema).filter(ConfiguracionSistema.id == 1).first()
    correo = (config.correo_recepcion_docs if config else None) or ""
    if correo.strip(): return correo.strip().lower()
    admin_principal = db.query(Usuario).filter(Usuario.rol == "admin", Usuario.activo == True).order_by(Usuario.id).first()
    return admin_principal.email.strip().lower() if admin_principal else ""
