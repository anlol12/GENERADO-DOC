from contextlib import asynccontextmanager
from core import settings
from database import Base, SessionLocal, engine
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from migrations import run_migrations
from models import ConfiguracionSistema
from routers import auth, usuarios, panel, documentos, usuario_documentos, solicitudes, ayuda

# --- Arranque: tablas, migraciones y configuración inicial ---
Base.metadata.create_all(bind=engine)
run_migrations()
# Al iniciar, crea la fila de configuración del sistema (id=1) si no existe
@asynccontextmanager
async def lifespan(app: FastAPI):
    db = SessionLocal()
    try:
        if db.query(ConfiguracionSistema).filter(ConfiguracionSistema.id == 1).first() is None:
            db.add(ConfiguracionSistema(id=1, correo_soporte="soporte@example.com"))
            db.commit()
    finally:
        db.close()
    yield
app = FastAPI(title=settings.APP_NAME, lifespan=lifespan)
# --- CORS y registro de routers ---
origins = [o.strip() for o in settings.CORS_ORIGINS.split(",")]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(usuarios.router)
app.include_router(panel.router)
app.include_router(documentos.router)
app.include_router(usuario_documentos.router)
app.include_router(solicitudes.router)
app.include_router(ayuda.router)
