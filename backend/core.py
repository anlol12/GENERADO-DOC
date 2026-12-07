import logging
import os
from email_service import EmailService
from settings import Settings


settings = Settings()


PLANTILLAS_DIR = os.path.join(settings.UPLOAD_DIR, "plantillas")


GENERADOS_DIR = os.path.join(settings.UPLOAD_DIR, "generados")


os.makedirs(PLANTILLAS_DIR, exist_ok=True)


os.makedirs(GENERADOS_DIR, exist_ok=True)


email_service = EmailService()


logger = logging.getLogger(__name__)
