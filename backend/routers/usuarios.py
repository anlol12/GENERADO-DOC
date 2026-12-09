import re
from account_service import PATRON_CORREO, _admins_activos, _asignar_email, _asignar_password, _enviar_invitacion, _lock_administradores, _usuario_json
from database import get_db
from dependencies import administrador_actual, usuario_actual
from fastapi import Depends, HTTPException, status
from models import Usuario
from schemas import ActualizarPerfilRequest, ActualizarUsuarioRequest, CrearUsuarioRequest
from security import hash_password, verify_password
from sqlalchemy import func
from sqlalchemy.orm import Session
from fastapi import APIRouter

router = APIRouter()


# --- Gestión de usuarios ---
# Admin: lista usuarios
@router.get("/api/admin/usuarios")
def listar_usuarios(db: Session = Depends(get_db), admin: Usuario = Depends(administrador_actual)):
    usuarios = db.query(Usuario).all()
    return [
        _usuario_json(u)
        for u in usuarios
    ]


# Admin: crea un usuario y le envía la invitación
@router.post("/api/admin/usuarios", status_code=status.HTTP_201_CREATED)
def crear_usuario_admin(payload: CrearUsuarioRequest, db: Session = Depends(get_db), admin: Usuario = Depends(administrador_actual)):
    nombre, email = payload.nombre_completo.strip(), payload.email.strip().lower()
    if not nombre or not email or len(payload.password) < 8 or payload.rol not in ("admin", "usuario"):
        raise HTTPException(status_code=400, detail="Los campos son inválidos")
    if db.query(Usuario).filter(func.lower(func.trim(Usuario.email)) == email).first():
        raise HTTPException(status_code=400, detail="El correo ya está registrado")
    invitacion = (payload.correo_invitacion or "").strip().lower()
    if invitacion and not re.fullmatch(PATRON_CORREO, invitacion):
        raise HTTPException(status_code=400, detail="El correo de invitación no es válido")
    destino = invitacion or email
    nuevo = Usuario(nombre_completo=nombre, email=email, password_hash=hash_password(payload.password), rol=payload.rol,
                    correo_notificacion=destino)
    db.add(nuevo); db.commit(); db.refresh(nuevo)
    enviada = _enviar_invitacion(destino, nombre, email, payload.password)
    return {**_usuario_json(nuevo), "correo_notificacion": destino, "invitacion_enviada": enviada}


# Admin: edita datos, rol o estado de un usuario
@router.patch("/api/admin/usuarios/{user_id}")
def actualizar_usuario_admin(user_id: int, payload: ActualizarUsuarioRequest, db: Session = Depends(get_db), admin: Usuario = Depends(administrador_actual)):
    with _lock_administradores:
        usuario = db.query(Usuario).filter(Usuario.id == user_id).first()
        if not usuario: raise HTTPException(status_code=404, detail="Usuario no encontrado")
        if payload.rol is not None and payload.rol not in ("admin", "usuario"):
            raise HTTPException(status_code=400, detail="El rol debe ser 'admin' o 'usuario'")
        if usuario.id == admin.id and ((payload.activo is False) or payload.rol == "usuario"):
            raise HTTPException(status_code=400, detail="No puede desactivarse ni quitarse el rol de administrador")
        pierde_admin = payload.activo is False or payload.rol == "usuario"
        if usuario.rol == "admin" and usuario.activo and pierde_admin and _admins_activos(db) <= 1:
            raise HTTPException(status_code=400, detail="No se puede desactivar ni degradar al único administrador activo del sistema")
        if payload.activo is not None: usuario.activo = payload.activo
        if payload.rol is not None: usuario.rol = payload.rol
        db.commit(); db.refresh(usuario)
    return _usuario_json(usuario)


# --- Perfil ---
# El usuario actualiza su propio perfil
@router.put("/api/usuario/perfil")
def actualizar_perfil(payload: ActualizarPerfilRequest, db: Session = Depends(get_db), usuario: Usuario = Depends(usuario_actual)):
    if payload.password_nueva:
        if not payload.password_actual or not verify_password(payload.password_actual, usuario.password_hash):
            raise HTTPException(status_code=400, detail="La contraseña actual es incorrecta")
        if len(payload.password_nueva) < 8:
            raise HTTPException(status_code=400, detail="La contraseña nueva debe tener al menos 8 caracteres")
        _asignar_password(usuario, payload.password_nueva)
    if payload.nombre_completo is not None:
        if not payload.nombre_completo.strip():
            raise HTTPException(status_code=400, detail="El nombre no puede estar vacío")
        usuario.nombre_completo = payload.nombre_completo.strip()
    if payload.email is not None:
        email = payload.email.strip().lower()
        if not email or "@" not in email:
            raise HTTPException(status_code=400, detail="Correo electrónico inválido")
        otro = db.query(Usuario).filter(func.lower(func.trim(Usuario.email)) == email, Usuario.id != usuario.id).first()
        if otro:
            raise HTTPException(status_code=400, detail="El correo ya está registrado")
        _asignar_email(usuario, email)
    db.commit(); db.refresh(usuario)
    return _usuario_json(usuario)
