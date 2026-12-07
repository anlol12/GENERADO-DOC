from typing import Optional
from pydantic import BaseModel

class ForgotPasswordRequest(BaseModel):
    email: str

class VerifyResetCodeRequest(BaseModel):
    email: str
    code: str

class ResetPasswordRequest(BaseModel):
    email: str
    code: str
    new_password: str

class CrearTicketRequest(BaseModel):
    categoria: str
    prioridad: str
    documento_relacionado_id: Optional[int] = None
    asunto: str
    descripcion: str
    captura_base64: Optional[str] = None

class ActualizarTicketRequest(BaseModel):
    estado: Optional[str] = None
    respuesta_admin: Optional[str] = None

class LoginRequest(BaseModel):
    email: str
    password: str

class CrearUsuarioRequest(BaseModel):
    nombre_completo: str
    email: str
    password: str
    rol: str = "usuario"
    correo_invitacion: Optional[str] = None

class CambiarPasswordPeriodicoRequest(BaseModel):
    password_actual: str
    password_nueva: str

class GuardarPlantillaRequest(BaseModel):
    name: str
    labels: list = []
    boxes: list = []
    detected_fonts: list = []

class PublicarDocumentoRequest(BaseModel):
    published: Optional[bool] = None
    assigned_user_id: Optional[int] = None
    clear_assigned_user: bool = False

class ActualizarUsuarioRequest(BaseModel):
    activo: Optional[bool] = None
    rol: Optional[str] = None

class CrearReporteRequest(BaseModel):
    titulo: str
    descripcion: str

class ActualizarReporteRequest(BaseModel):
    estado: str

class ActualizarConfiguracionRequest(BaseModel):
    nombre: Optional[str] = None
    email: Optional[str] = None
    correo_soporte: Optional[str] = None
    correo_recepcion_docs: Optional[str] = None
    password_actual: Optional[str] = None
    password_nueva: Optional[str] = None

class SetupAdminRequest(BaseModel):
    nombre_completo: str
    email: str
    password: str

class ActualizarPerfilRequest(BaseModel):
    nombre_completo: Optional[str] = None
    email: Optional[str] = None
    password_actual: Optional[str] = None
    password_nueva: Optional[str] = None

class ResolverSolicitudAccesoRequest(BaseModel):
    aprobar: bool

class GuardarBorradorRequest(BaseModel):
    valores: dict = {}

class EnviarDocumentoCorreoRequest(BaseModel):
    valores: dict = {}

class SolicitarEdicionRequest(BaseModel):
    motivo: str

class ResolverSolicitudEdicionRequest(BaseModel):
    aprobar: bool
    comentario_admin: Optional[str] = None

