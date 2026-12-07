from datetime import datetime, timezone
from database import engine

def _migrar_columnas_documentos():
    from sqlalchemy import inspect, text

    existentes = {c["name"] for c in inspect(engine).get_columns("documentos")}
    nuevas = {
        "template_id": "INTEGER REFERENCES documentos(id)",
        "valores_json": "TEXT DEFAULT '{}'",
        "enviado_en": "DATETIME",
        "revocado_en_origen": "BOOLEAN DEFAULT 0",
        "completado": "BOOLEAN DEFAULT 0",
        "fecha_completado": "DATETIME",
        "acceso_solicitado": "BOOLEAN DEFAULT 0 NOT NULL",
        "acceso_solicitado_en": "DATETIME",
        "bloqueado_por_envio": "BOOLEAN DEFAULT 0",
        "solicitud_edicion_pendiente": "BOOLEAN DEFAULT 0",
        "motivo_solicitud_edicion": "TEXT",
        "solicitud_edicion_en": "DATETIME",
        "respuesta_admin_edicion": "TEXT",
    }
    with engine.begin() as conn:
        for nombre, ddl in nuevas.items():
            if nombre not in existentes:
                conn.execute(text(f"ALTER TABLE documentos ADD COLUMN {nombre} {ddl}"))
        if "bloqueado_por_envio" not in existentes:
            conn.execute(text(
                "UPDATE documentos SET bloqueado_por_envio = 1 "
                "WHERE assigned_user_id IS NOT NULL AND (enviado_en IS NOT NULL OR completado = 1)"
            ))


def _migrar_configuracion_sistema():
    from sqlalchemy import inspect, text
    existentes = {c["name"] for c in inspect(engine).get_columns("configuracion_sistema")}
    if "correo_recepcion_docs" not in existentes:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE configuracion_sistema ADD COLUMN correo_recepcion_docs VARCHAR"))


def _migrar_columnas_usuarios():
    from sqlalchemy import inspect, text
    existentes = {c["name"] for c in inspect(engine).get_columns("usuarios")}
    with engine.begin() as conn:
        if "password_actualizada_en" not in existentes:
            conn.execute(text("ALTER TABLE usuarios ADD COLUMN password_actualizada_en DATETIME"))
            conn.execute(text("UPDATE usuarios SET password_actualizada_en = :ahora"),
                         {"ahora": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S.%f")})
        if "correo_notificacion" not in existentes:
            conn.execute(text("ALTER TABLE usuarios ADD COLUMN correo_notificacion VARCHAR"))


def run_migrations():
    _migrar_columnas_documentos()
    _migrar_configuracion_sistema()
    _migrar_columnas_usuarios()
