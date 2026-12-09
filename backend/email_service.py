import logging
import os
import ssl
import html as html_module
import re
import smtplib
from email.message import EmailMessage
from pathlib import Path
from typing import Iterable, Optional

from dotenv import load_dotenv

load_dotenv()
logger = logging.getLogger(__name__)

# Escapa HTML para incluir datos del usuario en correos
def escape_html(value):
    return html_module.escape(str(value or ""), quote=True)

# Quita saltos de línea del asunto
def clean_subject(value):
    return re.sub(r"[\r\n]+", " ", str(value or "")).strip()


# Cliente SMTP configurado por variables de entorno
class EmailService:
    def __init__(self):
        self.host = os.getenv("SMTP_HOST")
        self.port = int(os.getenv("SMTP_PORT", "587"))
        self.user = os.getenv("SMTP_USER")
        self.password = os.getenv("SMTP_PASSWORD")
        self.sender = os.getenv("SMTP_FROM") or self.user or "noreply@localhost"
        self.admin_email = os.getenv("ADMIN_EMAIL")

    # Envía un correo HTML con PDFs adjuntos; sin SMTP solo lo registra y devuelve False
    def send_email(self, to: str, subject: str, html: str, attachments: Optional[Iterable[str]] = None, text: Optional[str] = None):
        if not self.host:
            logger.info("[Email dev] To=%s Subject=%s", to, subject)
            return False
        msg = EmailMessage()
        msg["Subject"] = clean_subject(subject)
        msg["From"] = self.sender
        msg["To"] = to
        msg.set_content(text or "Este mensaje requiere un cliente compatible con HTML.")
        msg.add_alternative(html, subtype="html")
        for attachment in attachments or []:
            path = Path(attachment)
            data = path.read_bytes()
            msg.add_attachment(data, maintype="application", subtype="pdf", filename=path.name)
        with smtplib.SMTP(self.host, self.port, timeout=20) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            if self.user:
                smtp.login(self.user, self.password or "")
            smtp.send_message(msg)
        return True

    # Envía el PDF terminado a cada destinatario y devuelve el resultado por correo
    def send_document_completed(self, recipients: Iterable[str], doc_name: str, sent_at: str, pdf_path: str) -> dict:
        html = f"<html><body><h2>Documento completado</h2><p>Documento: {escape_html(doc_name)}</p><p>Fecha y hora: {escape_html(sent_at)}</p></body></html>"
        resultado = {}
        for to in dict.fromkeys(r.strip() for r in recipients if r and r.strip()):
            try:
                resultado[to] = bool(self.send_email(to, clean_subject(f"Documento completado: {doc_name}"), html, [pdf_path]))
            except Exception:
                logger.exception("No se pudo enviar el documento a %s", to)
                resultado[to] = False
        return resultado
