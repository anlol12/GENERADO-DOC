import jwt
from database import get_db
from datetime import datetime, timedelta, timezone
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from models import Usuario
from security import SECRET_KEY
from sqlalchemy.orm import Session
from typing import Optional


bearer_scheme = HTTPBearer(auto_error=False)


# Valida el JWT y devuelve el usuario activo, sin revisar si su contraseña venció
def usuario_sin_validar_vencimiento(credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme), db: Session = Depends(get_db)):
    if not credentials:
        raise HTTPException(status_code=401, detail="Autenticación requerida")
    try:
        datos = jwt.decode(credentials.credentials, SECRET_KEY, algorithms=["HS256"], options={"require": ["exp"]})
        usuario_id = int(datos.get("id"))
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Tu sesión ha expirado. Inicia sesión nuevamente.")
    except Exception:
        raise HTTPException(status_code=401, detail="Token inválido")
    usuario = db.query(Usuario).filter(Usuario.id == usuario_id, Usuario.activo == True).first()
    if not usuario:
        raise HTTPException(status_code=401, detail="Usuario no válido")
    return usuario


# Usuario autenticado; bloquea con 403 si su contraseña superó la vigencia
def usuario_actual(usuario: Usuario = Depends(usuario_sin_validar_vencimiento)):
    if _password_vencida(usuario):
        raise HTTPException(status_code=403, detail="Tu contrase\u00f1a ha vencido. Debes actualizarla para continuar.")
    return usuario


# Exige rol administrador
def administrador_actual(usuario: Usuario = Depends(usuario_actual)):
    if usuario.rol != "admin":
        raise HTTPException(status_code=403, detail="Se requiere rol de administrador")
    return usuario


DIAS_VIGENCIA_PASSWORD = 180


# True si la contraseña tiene 180 días o más sin actualizarse
def _password_vencida(usuario: Usuario) -> bool:
    fecha = usuario.password_actualizada_en
    if fecha is None:
        return True
    if fecha.tzinfo is None:
        fecha = fecha.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc) - fecha >= timedelta(days=DIAS_VIGENCIA_PASSWORD)
