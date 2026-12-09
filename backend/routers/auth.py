import hashlib
import hmac
import re
import secrets
from account_service import _admins_activos, _asignar_password, _avisar_password_vencida, _lock_administradores, _usuario_json
from core import email_service, logger
from database import get_db
from datetime import datetime, timedelta, timezone
from dependencies import _password_vencida, usuario_sin_validar_vencimiento
from fastapi import BackgroundTasks, Depends, HTTPException, status
from models import PasswordReset, Usuario
from schemas import CambiarPasswordPeriodicoRequest, ForgotPasswordRequest, LoginRequest, ResetPasswordRequest, SetupAdminRequest, VerifyResetCodeRequest
from security import create_access_token, hash_password, verify_password
from sqlalchemy import func
from sqlalchemy.orm import Session
from fastapi import APIRouter

router = APIRouter()


_reset_failed_attempts = {}


_reset_last_issued = {}


# --- Configuración inicial y recuperación de contraseña ---
# Indica si ya existe algún administrador
@router.get("/api/auth/setup-status")
def setup_status(db: Session = Depends(get_db)):
    return {"needs_setup": _admins_activos(db) == 0}


# Crea el primer administrador (solo mientras no haya ninguno)
@router.post("/api/auth/setup-admin", status_code=status.HTTP_201_CREATED)
def setup_admin(payload: SetupAdminRequest, db: Session = Depends(get_db)):
    with _lock_administradores:
        if _admins_activos(db) > 0:
            raise HTTPException(status_code=403, detail="Ya existe un administrador activo en el sistema")
        nombre, email = payload.nombre_completo.strip(), payload.email.strip().lower()
        if not nombre or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) or len(payload.password) < 8:
            raise HTTPException(status_code=400, detail="Escribe un nombre, un correo válido y una contraseña de al menos 8 caracteres")
        if db.query(Usuario).filter(func.lower(func.trim(Usuario.email)) == email).first():
            raise HTTPException(status_code=400, detail="El correo ya está registrado. Usa uno diferente.")
        admin = Usuario(nombre_completo=nombre, email=email, password_hash=hash_password(payload.password), rol="admin", activo=True)
        db.add(admin)
        db.commit()
        db.refresh(admin)
    token = create_access_token({"sub": admin.email, "rol": admin.rol, "id": admin.id})
    return {"access_token": token, "token_type": "bearer", "usuario": _usuario_json(admin)}


# Genera y envía por correo un código de recuperación
@router.post("/api/auth/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    usuario = db.query(Usuario).filter(func.lower(func.trim(Usuario.email)) == email).first()
    if usuario and usuario.activo:
        last = _reset_last_issued.get(usuario.id)
        now_ts = datetime.now(timezone.utc).timestamp()
        if last and now_ts - last < 60:
            return {"message": "Si el correo est\u00e1 registrado, recibir\u00e1s instrucciones para recuperar tu contrase\u00f1a."}
        _reset_last_issued[usuario.id] = now_ts
        _reset_failed_attempts.pop(usuario.id, None)
        code = f"{secrets.randbelow(1000000):06d}"
        now = datetime.now(timezone.utc)
        db.query(PasswordReset).filter(PasswordReset.usuario_id == usuario.id, PasswordReset.used == False).update({"used": True})
        db.add(PasswordReset(email=usuario.email, usuario_id=usuario.id, code_hash=hashlib.sha256(code.encode()).hexdigest(), expires_at=now + timedelta(minutes=15), used=False))
        db.commit()
        try:
            email_service.send_email(usuario.email, "Recuperación de contraseña", f"<html><body><h2>Recuperación de contraseña</h2><p>Tu código es <strong>{code}</strong>.</p><p>Vence en 15 minutos. Si no solicitaste este cambio, ignora este correo.</p></body></html>")
        except Exception:
            logger.exception("Fallo SMTP al enviar c\u00f3digo de recuperaci\u00f3n")
    return {"message": "Si el correo está registrado, recibirás instrucciones para recuperar tu contraseña."}


# Verifica que el código de recuperación sea correcto y no haya vencido
def _reset_valido(email: str, code: str, db: Session):
    usuario = db.query(Usuario).filter(func.lower(func.trim(Usuario.email)) == email.strip().lower(), Usuario.activo == True).first()
    if not usuario:
        return None
    ahora = datetime.now(timezone.utc)
    candidate = hashlib.sha256(code.encode()).hexdigest()
    rows = db.query(PasswordReset).filter(PasswordReset.usuario_id == usuario.id, PasswordReset.used == False).order_by(PasswordReset.id.desc()).all()
    for row in rows:
        expiry = row.expires_at.replace(tzinfo=timezone.utc) if row.expires_at.tzinfo is None else row.expires_at
        if expiry > ahora and hmac.compare_digest(row.code_hash, candidate):
            return row
    return None


# Cuenta intentos fallidos del código y lo invalida al excederlos
def _register_reset_failure(user_id: int, db: Session):
    count = _reset_failed_attempts.get(user_id, 0) + 1
    _reset_failed_attempts[user_id] = count
    if count >= 5:
        db.query(PasswordReset).filter(PasswordReset.usuario_id == user_id, PasswordReset.used == False).update({"used": True})
        db.commit()


# Comprueba el código de recuperación sin cambiar la contraseña
@router.post("/api/auth/verify-reset-code")
def verify_reset_code(payload: VerifyResetCodeRequest, db: Session = Depends(get_db)):
    user = db.query(Usuario).filter(func.lower(func.trim(Usuario.email)) == payload.email.strip().lower()).first()
    valid = user is not None and _reset_failed_attempts.get(user.id, 0) < 5 and _reset_valido(payload.email, payload.code, db) is not None
    if user and not valid: _register_reset_failure(user.id, db)
    return {"valid": valid, "message": "Código válido." if valid else "El código es inválido o ha vencido."}


# Cambia la contraseña usando el código de recuperación
@router.post("/api/auth/reset-password")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    if len(payload.new_password) < 8:
        raise HTTPException(status_code=400, detail="La contraseña debe tener al menos 8 caracteres.")
    user = db.query(Usuario).filter(func.lower(func.trim(Usuario.email)) == payload.email.strip().lower()).first()
    reset = _reset_valido(payload.email, payload.code, db) if user and _reset_failed_attempts.get(user.id, 0) < 5 else None
    if not reset:
        if user: _register_reset_failure(user.id, db)
        raise HTTPException(status_code=400, detail="El código es inválido o ha vencido.")
    usuario = db.query(Usuario).filter(Usuario.id == reset.usuario_id).first()
    _asignar_password(usuario, payload.new_password)
    _reset_failed_attempts.pop(usuario.id, None)
    _reset_last_issued.pop(usuario.id, None)
    reset.used = True
    db.query(PasswordReset).filter(PasswordReset.usuario_id == usuario.id, PasswordReset.used == False).update({"used": True})
    db.commit()
    try:
        email_service.send_email(usuario.email, "Contraseña actualizada", "<html><body><h2>Contraseña actualizada</h2><p>La contraseña de tu cuenta fue cambiada correctamente.</p></body></html>")
    except Exception:
        logger.exception("Fallo SMTP al notificar cambio de contrase\u00f1a")
    return {"message": "La contraseña se actualizó correctamente."}


# --- Sesión ---
# Inicia sesión y devuelve el JWT; avisa si la contraseña venció
@router.post("/api/auth/login")
def login(payload: LoginRequest, background: BackgroundTasks, db: Session = Depends(get_db)):
    usuario = db.query(Usuario).filter(func.lower(func.trim(Usuario.email)) == payload.email.strip().lower()).first()

    if not usuario or not verify_password(payload.password, usuario.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Correo electrónico o contraseña incorrectos",
        )

    if not usuario.activo:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Usuario desactivado",
        )

    token = create_access_token({"sub": usuario.email, "rol": usuario.rol, "id": usuario.id})

    vencida = _password_vencida(usuario)
    if vencida:
        background.add_task(_avisar_password_vencida, usuario.correo_notificacion or usuario.email)

    return {
        "access_token": token,
        "token_type": "bearer",
        "requiere_cambio_password": vencida,
        "usuario": {
            "id": usuario.id,
            "nombre_completo": usuario.nombre_completo,
            "email": usuario.email,
            "rol": usuario.rol,
        },
    }


# Cambia la contraseña vencida (permitido aunque haya expirado)
@router.post("/api/auth/cambiar-password-periodico")
def cambiar_password_periodico(payload: CambiarPasswordPeriodicoRequest, db: Session = Depends(get_db), usuario: Usuario = Depends(usuario_sin_validar_vencimiento)):
    if not verify_password(payload.password_actual, usuario.password_hash):
        raise HTTPException(status_code=400, detail="La contraseña actual es incorrecta")
    if len(payload.password_nueva) < 8:
        raise HTTPException(status_code=400, detail="La contraseña nueva debe tener al menos 8 caracteres")
    if verify_password(payload.password_nueva, usuario.password_hash):
        raise HTTPException(status_code=400, detail="La contraseña nueva debe ser distinta a la actual")
    _asignar_password(usuario, payload.password_nueva)
    db.commit()
    return {"message": "La contraseña se actualizó correctamente."}
