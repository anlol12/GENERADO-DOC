import fitz
import json
import os
import uuid
from core import PLANTILLAS_DIR
from database import get_db
from datetime import datetime, timezone
from dependencies import administrador_actual, usuario_actual
from document_service import _autorizar_acceso_documento, _consolidar_copias, _copias_de_plantilla, _limpiar_bloqueo, _sincronizar_copia_plantilla, _tiene_trabajo
from fastapi import Depends, File, Form, HTTPException, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from models import Documento, Usuario
from pdf_service import convertir_docx_a_pdf, nombre_pdf
from schemas import GuardarPlantillaRequest, PublicarDocumentoRequest
from serializers import serialize_doc
from sqlalchemy.orm import Session
from fastapi import APIRouter

router = APIRouter()


def _separar_trabajo(db: Session, doc: Documento) -> None:
    """Mueve el trabajo de una plantilla asignada a una copia revocada del usuario y deja la plantilla limpia."""
    db.add(Documento(
        name=doc.name, file_name=doc.file_name, stored_path=doc.stored_path,
        kind=doc.kind, published=False, assigned_user_id=doc.assigned_user_id,
        visto=doc.visto, labels_json=doc.labels_json, boxes_json=doc.boxes_json,
        detected_fonts_json=doc.detected_fonts_json, template_id=doc.id,
        valores_json=doc.valores_json, enviado_en=doc.enviado_en,
        revocado_en_origen=True, modified_at=doc.modified_at,
        completado=doc.completado, fecha_completado=doc.fecha_completado,
        bloqueado_por_envio=doc.bloqueado_por_envio,
        solicitud_edicion_pendiente=doc.solicitud_edicion_pendiente,
        motivo_solicitud_edicion=doc.motivo_solicitud_edicion,
        solicitud_edicion_en=doc.solicitud_edicion_en,
        respuesta_admin_edicion=doc.respuesta_admin_edicion,
    ))
    _limpiar_bloqueo(doc)
    doc.assigned_user_id = None
    doc.valores_json = "{}"
    doc.enviado_en = None
    doc.completado = False
    doc.fecha_completado = None
    doc.revocado_en_origen = False


# --- Plantillas: consulta ---
# Admin: lista todas las plantillas
@router.get("/api/documentos")
def listar_documentos(db: Session = Depends(get_db), admin: Usuario = Depends(administrador_actual)):
    docs = (
        db.query(Documento)
        .filter(
            Documento.template_id.is_(None),
            # Los documentos de usuario conservados tras eliminar su plantilla no son plantillas.
            ~(Documento.assigned_user_id.isnot(None) & Documento.revocado_en_origen.is_(True)),
        )
        .order_by(Documento.modified_at.desc())
        .all()
    )
    users = {u.id: u for u in db.query(Usuario).all()}
    return [serialize_doc(d, db, include_schema=False, users_by_id=users) for d in docs]


# Plantillas publicadas visibles para cualquier usuario
@router.get("/api/documentos/publicos")
def listar_documentos_publicos(db: Session = Depends(get_db), usuario: Usuario = Depends(usuario_actual)):
    docs = (
        db.query(Documento)
        .filter(Documento.published == True)
        .order_by(Documento.modified_at.desc())
        .all()
    )
    users = {u.id: u for u in db.query(Usuario).all()}
    return [serialize_doc(d, db, include_schema=False, users_by_id=users, requester=usuario) for d in docs]


# Devuelve un documento si el usuario tiene acceso
@router.get("/api/documentos/{doc_id}")
def obtener_documento(doc_id: int, db: Session = Depends(get_db), usuario: Usuario = Depends(usuario_actual)):
    doc = db.query(Documento).filter(Documento.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Documento no encontrado")
    _autorizar_acceso_documento(doc, usuario)
    _sincronizar_copia_plantilla(doc, db)
    return serialize_doc(doc, db, include_schema=True, requester=usuario)


# Descarga el archivo original de la plantilla
@router.get("/api/documentos/{doc_id}/archivo")
def descargar_archivo_plantilla(doc_id: int, db: Session = Depends(get_db), usuario: Usuario = Depends(usuario_actual)):
    doc = db.query(Documento).filter(Documento.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Documento no encontrado")
    _autorizar_acceso_documento(doc, usuario)

    file_path = os.path.join(PLANTILLAS_DIR, doc.stored_path)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="El archivo físico no existe en el servidor")

    media_type = (
        "application/pdf"
        if doc.kind == "pdf"
        else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
    return FileResponse(path=file_path, media_type=media_type, filename=nombre_pdf(doc.file_name))


# --- Plantillas: alta, edición y borrado ---
# Sube un PDF/DOCX (convierte Word a PDF) y crea la plantilla
@router.post("/api/documentos", status_code=status.HTTP_201_CREATED)
async def subir_documento(
    file: UploadFile = File(...),
    name: str = Form(...),
    db: Session = Depends(get_db),
    admin: Usuario = Depends(administrador_actual),
):
    original_name = file.filename or "documento.pdf"
    lower = original_name.lower()
    if not lower.endswith((".pdf", ".docx")):
        raise HTTPException(status_code=400, detail="Formato no soportado. Solo se permiten archivos PDF (.pdf) o Word (.docx).")
    content = await file.read()
    if len(content) > 20 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="El archivo no puede superar 20 MB.")
    if lower.endswith(".docx"):
        # La plantilla se guarda siempre como PDF para que editor, usuario y estampado funcionen igual.
        content = await run_in_threadpool(convertir_docx_a_pdf, content)
    try:
        check_pdf = fitz.open(stream=content, filetype="pdf")
        valid_pdf = check_pdf.is_pdf and len(check_pdf) > 0 and not check_pdf.needs_pass
        check_pdf.close()
    except Exception:
        valid_pdf = False
    if not valid_pdf:
        raise HTTPException(status_code=422, detail="El archivo debe ser un PDF v\u00e1lido, con p\u00e1ginas y sin contrase\u00f1a.")
    kind = "pdf"

    ext = ".pdf"
    stored_filename = f"{uuid.uuid4().hex}{ext}"
    dest_path = os.path.join(PLANTILLAS_DIR, stored_filename)

    with open(dest_path, "wb") as buffer:
        buffer.write(content)

    nuevo = Documento(
        name=name.strip() or os.path.splitext(os.path.basename(original_name))[0].strip() or "Documento",
        file_name=original_name,
        stored_path=stored_filename,
        kind=kind,
        published=False,
        assigned_user_id=None,
        labels_json="[]",
        boxes_json="[]",
        detected_fonts_json="[]",
        modified_at=datetime.now(timezone.utc),
    )
    db.add(nuevo)
    db.commit()
    db.refresh(nuevo)
    return serialize_doc(nuevo, db, include_schema=True)


# Guarda cajas, etiquetas y fuentes del editor
@router.put("/api/documentos/{doc_id}")
def guardar_cambios_documento(
    doc_id: int,
    payload: GuardarPlantillaRequest,
    db: Session = Depends(get_db),
    admin: Usuario = Depends(administrador_actual),
):
    doc = db.query(Documento).filter(Documento.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Documento no encontrado")

    doc.name = payload.name.strip() or doc.name
    doc.labels_json = json.dumps(payload.labels, ensure_ascii=False)
    doc.boxes_json = json.dumps(payload.boxes, ensure_ascii=False)
    doc.detected_fonts_json = json.dumps(payload.detected_fonts, ensure_ascii=False)
    doc.modified_at = datetime.now(timezone.utc)

    # Propaga el nuevo esquema a las copias aún editables; sus valores_json no se tocan
    if doc.template_id is None:
        db.flush()
        for copia in db.query(Documento).filter(Documento.template_id == doc.id).all():
            _sincronizar_copia_plantilla(copia, db, commit=False)

    db.commit()
    db.refresh(doc)
    return serialize_doc(doc, db, include_schema=True)


# Publica la plantilla o la asigna/revoca a un usuario
@router.patch("/api/documentos/{doc_id}/publicar")
def publicar_o_asignar_documento(
    doc_id: int,
    payload: PublicarDocumentoRequest,
    db: Session = Depends(get_db),
    admin: Usuario = Depends(administrador_actual),
):
    doc = db.query(Documento).filter(Documento.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Documento no encontrado")

    if payload.published is not None:
        doc.published = payload.published
        if payload.published is False and doc.template_id is None:
            copias = db.query(Documento).filter(Documento.template_id == doc.id).all()
            for c in copias:
                if _tiene_trabajo(c):
                    c.revocado_en_origen = True
                else:
                    db.delete(c)

    if payload.clear_assigned_user:
        if _tiene_trabajo(doc):
            _separar_trabajo(db, doc)
        else:
            doc.assigned_user_id = None
            doc.valores_json = "{}"
            doc.enviado_en = None
            doc.completado = False
            doc.fecha_completado = None
            doc.revocado_en_origen = False
    elif payload.assigned_user_id is not None:
        usuario = db.query(Usuario).filter(Usuario.id == payload.assigned_user_id).first()
        if not usuario:
            raise HTTPException(status_code=404, detail="Usuario destino no encontrado")
        existentes = _copias_de_plantilla(db, doc, usuario.id)
        # Antes de reasignar, el trabajo guardado en la propia plantilla pasa a una copia de su dueño.
        if doc.assigned_user_id is not None and _tiene_trabajo(doc) and (doc.assigned_user_id != usuario.id or existentes):
            _separar_trabajo(db, doc)
            db.flush()
            existentes = _copias_de_plantilla(db, doc, usuario.id)
        if existentes:
            copia = _consolidar_copias(db, existentes)
            copia.template_id = doc.id
            copia.revocado_en_origen = False
            copia.acceso_solicitado = False
            copia.acceso_solicitado_en = None
            if not copia.completado and copia.enviado_en is None:
                copia.labels_json = doc.labels_json
                copia.boxes_json = doc.boxes_json
                copia.detected_fonts_json = doc.detected_fonts_json
                copia.name = doc.name
                copia.file_name = doc.file_name
                copia.stored_path = doc.stored_path
                copia.kind = doc.kind
            if doc.assigned_user_id is not None:
                doc.valores_json = "{}"
                doc.enviado_en = None
                doc.completado = False
                doc.fecha_completado = None
            doc.assigned_user_id = None
        else:
            if doc.assigned_user_id != usuario.id:
                _limpiar_bloqueo(doc)
                doc.valores_json = "{}"
                doc.enviado_en = None
                doc.completado = False
                doc.fecha_completado = None
            doc.assigned_user_id = usuario.id

    doc.modified_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(doc)
    return serialize_doc(doc, db, include_schema=False)


# Elimina la plantilla y su archivo
@router.delete("/api/documentos/{doc_id}")
def eliminar_documento(doc_id: int, db: Session = Depends(get_db), admin: Usuario = Depends(administrador_actual)):
    doc = db.query(Documento).filter(Documento.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Documento no encontrado")
    copias = db.query(Documento).filter(Documento.template_id == doc.id).all()
    rutas_candidatas = {doc.stored_path}
    for copia in copias:
        if _tiene_trabajo(copia):
            copia.template_id = None
            copia.revocado_en_origen = True
        else:
            rutas_candidatas.add(copia.stored_path)
            db.delete(copia)
    conservado = doc.assigned_user_id is not None and _tiene_trabajo(doc)
    if conservado:
        doc.template_id = None
        doc.published = False
        doc.revocado_en_origen = True
    else:
        db.delete(doc)
    db.flush()
    for ruta in rutas_candidatas:
        usada = db.query(Documento).filter(Documento.stored_path == ruta).first()
        if not usada:
            path = os.path.join(PLANTILLAS_DIR, ruta)
            if os.path.isfile(path):
                os.remove(path)
    db.commit()
    return {"ok": True, "mensaje": "Plantilla retirada; se conservó el trabajo del usuario" if conservado else "Documento eliminado"}
