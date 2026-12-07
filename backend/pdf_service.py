import logging
import os
from fastapi import HTTPException

logger = logging.getLogger(__name__)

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
