from datetime import datetime, timedelta, timezone
import os
from passlib.context import CryptContext
import jwt
from dotenv import load_dotenv

load_dotenv()
SECRET_KEY = os.getenv("SECRET_KEY")
if not SECRET_KEY:
    raise RuntimeError("SECRET_KEY is missing; set it in the environment or .env file.")
ALGORITHM = "HS256"

# Lee la duración de sesión (minutos) del entorno; usa el valor por defecto si es inválido
def _minutos_de_sesion(default: int = 480) -> int:
    try:
        minutos = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES") or default)
    except ValueError:
        return default
    return minutos if minutos > 0 else default


ACCESS_TOKEN_EXPIRE_MINUTES = _minutos_de_sesion()

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# Hash y verificación de contraseñas con bcrypt
def hash_password(password: str) -> str:
    return pwd_context.hash(password)

def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)

# Genera el JWT de sesión con fecha de expiración
def create_access_token(data: dict) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
