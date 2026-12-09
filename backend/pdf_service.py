import io
import logging
import os
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path
from fastapi import HTTPException

logger = logging.getLogger(__name__)

CONVERSION_TIMEOUT_S = 120


# Nombre de descarga siempre con extensión .pdf
def nombre_pdf(file_name: str) -> str:
    """Nombre de descarga: un .docx convertido se sirve siempre como .pdf."""
    base, ext = os.path.splitext(file_name or "documento")
    return f"{base or 'documento'}.pdf" if ext.lower() != ".pdf" else file_name


# Localiza el ejecutable de LibreOffice en el PATH o en rutas típicas
def _buscar_soffice() -> str | None:
    for nombre in ("soffice", "libreoffice"):
        ruta = shutil.which(nombre)
        if ruta:
            return ruta
    candidatas = [
        os.path.join(base, "LibreOffice", "program", "soffice.exe")
        for base in (os.environ.get("ProgramFiles"), os.environ.get("ProgramFiles(x86)")) if base
    ] + ["/Applications/LibreOffice.app/Contents/MacOS/soffice", "/usr/bin/soffice", "/opt/libreoffice/program/soffice"]
    return next((c for c in candidatas if os.path.isfile(c)), None)


# Convierte con LibreOffice en modo headless; True si generó el PDF
def _con_libreoffice(origen: str, destino: str, carpeta: str) -> bool:
    soffice = _buscar_soffice()
    if not soffice:
        return False
    # Perfil propio por conversión: evita bloqueos si hay varias conversiones o LibreOffice abierto.
    perfil = Path(carpeta, "perfil").as_uri()
    try:
        subprocess.run(
            [soffice, f"-env:UserInstallation={perfil}", "--headless", "--norestore", "--convert-to", "pdf", "--outdir", carpeta, origen],
            capture_output=True, timeout=CONVERSION_TIMEOUT_S, check=False,
        )
    except (OSError, subprocess.SubprocessError):
        logger.exception("Falló la conversión con LibreOffice")
        return False
    return os.path.isfile(destino) and os.path.getsize(destino) > 0


# Alternativa: convierte con Word vía docx2pdf
def _con_docx2pdf(origen: str, destino: str) -> bool:
    try:
        from docx2pdf import convert  # requiere Microsoft Word instalado
        convert(origen, destino)
    except Exception:
        logger.warning("docx2pdf no pudo convertir el documento", exc_info=True)
        return False
    return os.path.isfile(destino) and os.path.getsize(destino) > 0


# Valida que sea .docx y lo convierte a PDF; 503 si no hay conversor disponible
def convertir_docx_a_pdf(contenido: bytes) -> bytes:
    """Convierte un .docx a PDF conservando márgenes y tablas (LibreOffice, o Word vía docx2pdf)."""
    try:
        with zipfile.ZipFile(io.BytesIO(contenido)) as zf:
            es_docx = "word/document.xml" in zf.namelist()
    except zipfile.BadZipFile:
        es_docx = False
    if not es_docx:
        raise HTTPException(status_code=422, detail="El archivo no es un documento Word (.docx) válido.")
    with tempfile.TemporaryDirectory(prefix="docx_pdf_") as carpeta:
        origen = os.path.join(carpeta, "documento.docx")
        destino = os.path.join(carpeta, "documento.pdf")
        with open(origen, "wb") as f:
            f.write(contenido)
        if _con_libreoffice(origen, destino, carpeta) or _con_docx2pdf(origen, destino):
            with open(destino, "rb") as f:
                return f.read()
    raise HTTPException(
        status_code=503,
        detail="No se pudo convertir el documento Word a PDF. Instala LibreOffice en el servidor o sube el archivo en PDF.",
    )

# Ejecuta el estampado y borra el PDF parcial si algo falla
def generar_pdf_seguro(stamper, template_path, output_path, boxes, values):
    try:
        stamper(template_path, output_path, boxes, values)
    except HTTPException:
        if os.path.exists(output_path):
            os.remove(output_path)
        raise
    except Exception:
        logger.exception("No se pudo generar el PDF")
        if os.path.exists(output_path):
            os.remove(output_path)
        raise HTTPException(status_code=500, detail="No se pudo generar el PDF.")
