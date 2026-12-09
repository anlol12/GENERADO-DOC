import base64
import fitz
from fastapi import HTTPException


# Relación entre píxeles del editor y puntos del PDF
EDITOR_PX_POR_PT = 1.5


MIN_FONT_PT = 2.0


FUENTE_UNICODE = "uni"


# Inserta texto en la caja reduciendo la fuente hasta que quepa; 422 si no cabe ni al mínimo
def _insertar_texto_ajustado(page, rect, text: str, font_max: float, font_name: str = "helv", field_name: str = "campo", rotate: int = 0, probe_doc=None):
    size = max(float(font_max) / EDITOR_PX_POR_PT, MIN_FONT_PT)
    owns_probe = probe_doc is None
    if probe_doc is None:
        probe_doc = fitz.open()
    try:
        probe = probe_doc.new_page(width=page.rect.width, height=page.rect.height)
        if font_name == FUENTE_UNICODE:
            probe.insert_font(fontname=font_name, fontbuffer=fitz.Font("cjk").buffer)
            page.insert_font(fontname=font_name, fontbuffer=fitz.Font("cjk").buffer)
        while size >= MIN_FONT_PT:
            if min(rect.width, rect.height) < 4 and font_name != FUENTE_UNICODE and not page.rotation:
                font = fitz.Font(font_name)
                if font.text_length(text, fontsize=size) <= max(rect.width, rect.height):
                    page.insert_text((rect.x0, rect.y1 - 0.1), text, fontsize=size, fontname=font_name, color=(0, 0, 0), rotate=rotate)
                    return
            remaining = probe.insert_textbox(rect, text, fontsize=size, fontname=font_name, align=0, rotate=rotate)
            if remaining >= 0:
                page.insert_textbox(rect, text, fontsize=size, fontname=font_name, color=(0, 0, 0), align=0, rotate=rotate)
                return
            size -= 0.25
    finally:
        if owns_probe:
            probe_doc.close()
    raise HTTPException(status_code=422, detail=f"El texto del campo '{field_name}' no cabe en su caja.")


# Convierte coordenadas en % a puntos reales y estampa textos, parches blancos y firmas sobre el PDF
def estampar_pdf(template_path: str, output_path: str, boxes: list, valores: dict) -> None:
    pdf = fitz.open(template_path)
    probe_doc = fitz.open()
    try:
        for box in boxes:
            page_idx = int(box.get("page", 1)) - 1
            if page_idx < 0 or page_idx >= len(pdf):
                continue
            page = pdf[page_idx]
            pw, ph = page.rect.width, page.rect.height
            visual = fitz.Rect(float(box["x_pct"]) / 100.0 * pw, float(box["y_pct"]) / 100.0 * ph,
                (float(box["x_pct"]) + float(box["w_pct"])) / 100.0 * pw,
                (float(box["y_pct"]) + float(box["h_pct"])) / 100.0 * ph)
            rect = visual * page.derotation_matrix
            if rect.is_empty:
                continue

            lbl = str(box.get("label") or "")
            value = ""
            for key in (box.get("id"), box.get("labelId"), lbl, lbl.strip().lower()):
                if key and key in valores:
                    value = valores[key]
                    break
            value = value if isinstance(value, str) else str(value or "")
            is_patch = box.get("kind") == "patch"

            # Firma: inserta la imagen base64 validando que sea una imagen real
            if box.get("dataType") == "signature":
                if not value:
                    continue
                if not value.startswith("data:image/"):
                    raise HTTPException(status_code=422, detail=f"La firma del campo '{lbl or box.get('id') or 'firma'}' no es una imagen v\u00e1lida.")
                try:
                    img_bytes = base64.b64decode(value.split(",", 1)[1], validate=True)
                    image_doc = fitz.open(stream=img_bytes, filetype="image")
                    image_doc.close()
                except Exception as exc:
                    raise HTTPException(status_code=422, detail=f"La firma del campo '{lbl or box.get('id') or 'firma'}' tiene un formato no soportado.") from exc
                page.insert_image(rect, stream=img_bytes, keep_proportion=True, rotate=(360 - page.rotation) % 360)
                continue

            # Texto/parche: el parche tapa con blanco y escribe el valor (o el texto original); elige la fuente según la familia
            text = value.strip() or (box.get("text", "") if is_patch else "")
            if is_patch:
                page.draw_rect(rect, color=None, fill=(1, 1, 1), overlay=True)
            if text:
                family = str(box.get("fontFamily") or "sans").lower()
                es_serif = "times" in family or ("serif" in family and "sans" not in family)
                font_name = "tiro" if es_serif else ("cour" if ("mono" in family or "courier" in family) else "helv")
                if any(ord(char) > 255 for char in text):
                    font_name = FUENTE_UNICODE
                _insertar_texto_ajustado(page, rect, text, float(box.get("font_max") or 11), font_name, lbl or str(box.get("id") or "campo"), (360 - page.rotation) % 360, probe_doc)

        pdf.subset_fonts()
        pdf.save(output_path, garbage=3, deflate=True)
    finally:
        probe_doc.close()
        pdf.close()
