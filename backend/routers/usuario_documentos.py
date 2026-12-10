import json
import os
import uuid
from core import GENERADOS_DIR, PLANTILLAS_DIR, email_service
from database import get_db
from datetime import datetime, timezone
from dependencies import usuario_actual
from document_service import MENSAJE_BLOQUEADO, _consolidar_copias, _copias_de_plantilla, _correo_recepcion_documentos, _documentos_unicos_usuario, _limpiar_bloqueo, _sincronizar_copia_plantilla
from fastapi import Depends, HTTPException
from fastapi.responses import FileResponse
from models import Documento, Usuario
from pdf_service import generar_pdf_seguro
from pdf_stamping import estampar_pdf
from schemas import EnviarDocumentoCorreoRequest, GuardarBorradorRequest
from serializers import _utc, serialize_doc
from sqlalchemy.orm import Session
from starlette.background import BackgroundTask
from fastapi import APIRouter

router = APIRouter()


# --- Documentos del usuario ---
# Lista los documentos del usuario, consolidando duplicados
@router.get("/api/usuario/{usuario_id}/documentos")
def listar_documentos_usuario(usuario_id: int, db: Session = Depends(get_db), usuario: Usuario = Depends(usuario_actual)):
    if usuario.id != usuario_id and usuario.rol != "admin":
        raise HTTPException(status_code=403, detail="No tiene permiso para consultar estos documentos.")
    docs = (
        db.query(Documento)
        .filter(Documento.assigned_user_id == usuario_id)
        .order_by(Documento.modified_at.desc())
        .all()
    )

    docs = sorted(_documentos_unicos_usuario(db, docs), key=lambda d: _utc(d.modified_at), reverse=True)

    changed = False
    for d in docs:
        changed = _sincronizar_copia_plantilla(d, db, commit=False) or changed
    if changed:
        db.commit()
    user_ids = {d.assigned_user_id for d in docs if d.assigned_user_id is not None}
    users = {u.id: u for u in db.query(Usuario).filter(Usuario.id.in_(user_ids)).all()} if user_ids else {}
    correo_recepcion = _correo_recepcion_documentos(db)
    resultado = []
    for d in docs:
        item = serialize_doc(d, db, include_schema=True, users_by_id=users)
        item["visto"] = bool(d.visto)
        item["correoRecepcion"] = correo_recepcion
        resultado.append(item)
    return resultado


# Crea la copia de trabajo del usuario a partir de una plantilla
@router.post("/api/usuario/{usuario_id}/documentos/iniciar/{template_id}")
def iniciar_documento_desde_plantilla(
    usuario_id: int, template_id: int, db: Session = Depends(get_db), usuario_actual_: Usuario = Depends(usuario_actual)
):
    if usuario_actual_.id != usuario_id and usuario_actual_.rol != "admin":
        raise HTTPException(status_code=403, detail="No tiene permiso para iniciar documentos para este usuario.")
    """Crea (o reutiliza) la copia personal del usuario; la plantilla original no se modifica."""
    usuario = db.query(Usuario).filter(Usuario.id == usuario_id, Usuario.activo == True).first()
    if not usuario:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")

    plantilla = (
        db.query(Documento)
        .filter(
            Documento.id == template_id,
            Documento.published == True,
            Documento.template_id.is_(None),
        )
        .first()
    )
    if not plantilla:
        raise HTTPException(status_code=404, detail="Plantilla no encontrada o no publicada")

    existentes = _copias_de_plantilla(db, plantilla, usuario_id)
    copia = _consolidar_copias(db, existentes) if existentes else None
    if copia:
        if copia.template_id is None:
            copia.template_id = plantilla.id
        db.commit(); db.refresh(copia)
    if not copia:
        copia = Documento(
            name=plantilla.name,
            file_name=plantilla.file_name,
            stored_path=plantilla.stored_path,
            kind=plantilla.kind,
            published=False,
            assigned_user_id=usuario_id,
            visto=True,
            labels_json=plantilla.labels_json,
            boxes_json=plantilla.boxes_json,
            detected_fonts_json=plantilla.detected_fonts_json,
            template_id=plantilla.id,
            valores_json="{}",
        )
        db.add(copia)
        db.commit()
        db.refresh(copia)

    _sincronizar_copia_plantilla(copia, db)
    item = serialize_doc(copia, db, include_schema=True)
    item["visto"] = True
    return item


# Guarda los valores del borrador
@router.patch("/api/usuario/documentos/{doc_id}/borrador")
def guardar_borrador_documento(
    doc_id: int, payload: GuardarBorradorRequest, db: Session = Depends(get_db), usuario: Usuario = Depends(usuario_actual)
):
    doc = db.query(Documento).filter(Documento.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Documento no encontrado")
    if doc.assigned_user_id != usuario.id:
        raise HTTPException(status_code=403, detail="Solo el usuario asignado puede guardar este borrador")
    if doc.bloqueado_por_envio or doc.revocado_en_origen:
        raise HTTPException(status_code=403, detail=MENSAJE_BLOQUEADO)

    doc.valores_json = json.dumps(payload.valores, ensure_ascii=False)
    doc.modified_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": str(doc.id), "guardado": True}


# Marca el documento como visto
@router.patch("/api/usuario/documentos/{doc_id}/visto")
def marcar_documento_visto(doc_id: int, db: Session = Depends(get_db), usuario: Usuario = Depends(usuario_actual)):
    doc = db.query(Documento).filter(Documento.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Documento no encontrado")

    if doc.assigned_user_id != usuario.id:
        raise HTTPException(status_code=403, detail="Solo el usuario asignado puede marcar este documento como visto")
    doc.visto = True
    db.commit()
    return {"id": str(doc.id), "visto": True}


# --- Descargas y envío ---
# Descarga un archivo generado (PDF estampado)
@router.get("/api/usuario/documentos/{doc_id}/descargar/{archivo}")
def descargar_documento_generado(doc_id: int, archivo: str, db: Session = Depends(get_db), usuario: Usuario = Depends(usuario_actual)):
    doc = db.query(Documento).filter(Documento.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Documento no encontrado")

    if doc.assigned_user_id != usuario.id and usuario.rol != "admin":
        raise HTTPException(status_code=403, detail="No tiene permiso para descargar este documento.")

    if archivo != os.path.basename(archivo) or not archivo.endswith(".pdf") or not archivo.startswith(f"{doc.id}_"):
        raise HTTPException(status_code=400, detail="Nombre de archivo inválido")

    path = os.path.join(GENERADOS_DIR, archivo)
    if not os.path.isfile(path):
        raise HTTPException(status_code=404, detail="Archivo generado no encontrado")

    safe_name = "".join(c for c in doc.name if c.isalnum() or c in " -_").strip() or "documento"
    return FileResponse(
        path,
        media_type="application/pdf",
        filename=f"{safe_name}_completado.pdf",
    )


# Genera y descarga el PDF estampado con los valores actuales
@router.get("/api/usuario/documentos/{doc_id}/descargar")
def descargar_documento_directo(doc_id: int, db: Session = Depends(get_db), usuario: Usuario = Depends(usuario_actual)):
    doc = db.query(Documento).filter(Documento.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Documento no encontrado")
    if doc.assigned_user_id != usuario.id and usuario.rol != "admin":
        raise HTTPException(status_code=403, detail="No tiene permiso para descargar este documento.")
    _sincronizar_copia_plantilla(doc, db)
    if doc.kind != "pdf":
        raise HTTPException(status_code=400, detail="Solo se pueden generar archivos PDF con las plantillas disponibles.")
    template_path = os.path.join(PLANTILLAS_DIR, doc.stored_path)
    if not os.path.isfile(template_path):
        raise HTTPException(status_code=404, detail="Plantilla base no encontrada.")
    try: boxes = json.loads(doc.boxes_json or "[]")
    except json.JSONDecodeError: boxes = []
    try: valores = json.loads(doc.valores_json or "{}")
    except json.JSONDecodeError: valores = {}
    output_path = os.path.join(GENERADOS_DIR, f"tmp_{doc.id}_{uuid.uuid4().hex}.pdf")
    generar_pdf_seguro(estampar_pdf, template_path, output_path, boxes, valores)
    safe_name = "".join(c for c in doc.name if c.isalnum() or c in " -_").strip() or "documento"
    return FileResponse(output_path, media_type="application/pdf", filename=f"{safe_name}.pdf",
                        background=BackgroundTask(os.remove, output_path))


# Estampa el PDF, lo bloquea, lo guarda y lo envía por correo
@router.post("/api/usuario/documentos/{doc_id}/finalizar-y-enviar")
def finalizar_y_enviar_documento(doc_id: int, payload: EnviarDocumentoCorreoRequest, db: Session = Depends(get_db), usuario: Usuario = Depends(usuario_actual)):
    doc = db.query(Documento).filter(Documento.id == doc_id).first()
    if not doc: raise HTTPException(status_code=404, detail="Documento no encontrado.")
    if doc.assigned_user_id != usuario.id: raise HTTPException(status_code=403, detail="El documento no pertenece a este usuario.")
    if doc.bloqueado_por_envio or doc.revocado_en_origen: raise HTTPException(status_code=403, detail=MENSAJE_BLOQUEADO)
    if doc.kind != "pdf": raise HTTPException(status_code=400, detail="Solo se pueden generar archivos PDF con las plantillas disponibles.")
    template_path = os.path.join(PLANTILLAS_DIR, doc.stored_path)
    if not os.path.isfile(template_path): raise HTTPException(status_code=404, detail="Plantilla base no encontrada.")
    try: boxes = json.loads(doc.boxes_json or "[]")
    except json.JSONDecodeError: boxes = []
    filename = f"{doc.id}_{uuid.uuid4().hex}.pdf"
    output_path = os.path.join(GENERADOS_DIR, filename)
    generar_pdf_seguro(estampar_pdf, template_path, output_path, boxes, payload.valores)
    now = datetime.now(timezone.utc)
    doc.valores_json = json.dumps(payload.valores, ensure_ascii=False)
    doc.completado = True
    doc.fecha_completado = now
    doc.enviado_en = now
    _limpiar_bloqueo(doc)
    doc.bloqueado_por_envio = True
    db.commit()
    correo_empresa = _correo_recepcion_documentos(db)
    correo_usuario = usuario.email.strip().lower()
    enviados = email_service.send_document_completed([correo_usuario, correo_empresa], doc.name, now.isoformat(), output_path)
    ok_usuario = enviados.get(correo_usuario, False)
    ok_empresa = enviados.get(correo_empresa, False) if correo_empresa else False
    if ok_usuario and ok_empresa: mensaje = "Documento enviado a tu correo y a la bandeja de la empresa"
    elif ok_usuario or ok_empresa: mensaje = f"Documento '{doc.name}' generado, pero solo se pudo enviar a {'tu correo' if ok_usuario else 'la bandeja de la empresa'}."
    else: mensaje = f"Documento '{doc.name}' generado, pero no se pudo enviar por correo. Descárgalo desde aquí."
    return {"ok": True, "message": mensaje, "enviado_usuario": ok_usuario, "enviado_empresa": ok_empresa,
            "archivo_generado_url": f"/api/usuario/documentos/{doc.id}/descargar/{filename}", "fecha_completado": now.isoformat()}
