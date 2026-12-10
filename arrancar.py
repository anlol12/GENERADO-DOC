#!/usr/bin/env python3
"""Instala dependencias, configura .env y levanta Backend + Frontend."""
import os
import secrets
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
IS_WIN = os.name == "nt"
DEFAULT_BACKEND_ENV = (
    'CORS_ORIGINS="http://localhost:5173"\n'
    'UPLOAD_DIR="./uploads"\n'
    'DATABASE_URL="sqlite:///./app.db"\n'
)
PLACEHOLDERS = ("cambia_esta_clave", "reemplazar", "secret", "default", "changeme", "example")


def info(msg): print(f"[arrancar] {msg}", flush=True)


def fail(msg):
    print(f"[arrancar] ERROR: {msg}", file=sys.stderr, flush=True)
    sys.exit(1)


def run(cmd, cwd):
    if subprocess.call(cmd, cwd=str(cwd), shell=IS_WIN and cmd[0] == "npm") != 0:
        fail(f"Falló el comando: {' '.join(map(str, cmd))}")


# ---------- Paso 1 ----------
def check_tools():
    info("Paso 1: verificando herramientas base")
    if sys.version_info < (3, 9):
        fail("Se requiere Python 3.9 o superior.")
    if not shutil.which("npm"):
        fail("No se encontró 'npm'. Instala Node.js desde https://nodejs.org")


# ---------- Paso 2 ----------
def ensure_env_files():
    info("Paso 2: verificando archivos .env")
    if not (BACKEND / ".env").exists() and not (BACKEND / ".env.example").exists():
        BACKEND.mkdir(parents=True, exist_ok=True)
        (BACKEND / ".env").write_text(DEFAULT_BACKEND_ENV, encoding="utf-8")
        info("  backend/.env.example no existe; se creó backend/.env con valores por defecto")
    for folder in (BACKEND, FRONTEND):
        env, example = folder / ".env", folder / ".env.example"
        if env.exists():
            continue
        if example.exists():
            shutil.copyfile(example, env)
            info(f"  creado {env.relative_to(ROOT)} desde .env.example")
        else:
            env.touch()
            info(f"  {example.relative_to(ROOT)} no existe; se creó {env.relative_to(ROOT)} vacío")


# ---------- Paso 3 ----------
def _clean(value):
    return value.strip().strip("'\"").strip()


def read_secret_key():
    env = BACKEND / ".env"
    for line in env.read_text(encoding="utf-8").splitlines():
        s = line.strip()
        if s.startswith("export "):
            s = s[7:].lstrip()
        if s.startswith("SECRET_KEY") and "=" in s:
            name, _, value = s.partition("=")
            if name.strip() == "SECRET_KEY":
                return _clean(value)
    return None


def is_valid_key(value):
    if not value or len(value) < 32:
        return False
    return not any(p in value.lower() for p in PLACEHOLDERS)


def ensure_secret_key():
    info("Paso 3: verificando SECRET_KEY en backend/.env")
    env = BACKEND / ".env"
    if is_valid_key(read_secret_key()):
        info("  SECRET_KEY válida.")
        return
    new_line = f'SECRET_KEY="{secrets.token_urlsafe(48)}"'
    lines, replaced = [], False
    for line in env.read_text(encoding="utf-8").splitlines():
        s = line.strip()
        if s.startswith("export "):
            s = s[7:].lstrip()
        if not replaced and s.partition("=")[0].strip() == "SECRET_KEY" and "=" in s:
            lines.append(new_line)
            replaced = True
        elif s.partition("=")[0].strip() == "SECRET_KEY" and "=" in s:
            continue  # duplicados
        else:
            lines.append(line)
    if not replaced:
        lines.append(new_line)
    env.write_text("\n".join(lines) + "\n", encoding="utf-8")
    info("  Se generó una nueva SECRET_KEY local en backend/.env")


def confirm_secret_key():
    key = read_secret_key()
    if not key or len(key) < 32:
        fail("SECRET_KEY sigue vacía o es menor a 32 caracteres en backend/.env.")


# ---------- Localizar backend ----------
def find_backend():
    """Devuelve la carpeta que contiene main.py (por defecto backend/)."""
    global BACKEND
    if (BACKEND / "main.py").exists():
        return
    skip = {"venv", ".venv", "node_modules", ".git", "__pycache__", "frontend"}
    for dirpath, dirs, files in os.walk(ROOT):
        dirs[:] = [d for d in dirs if d not in skip]
        if "main.py" in files and "FastAPI" in (Path(dirpath) / "main.py").read_text(
                encoding="utf-8", errors="ignore"):
            BACKEND = Path(dirpath)
            info(f"  main.py encontrado en {BACKEND.relative_to(ROOT) or '.'}; se usará como carpeta del backend")
            return
    fail("No se encontró main.py del backend. Probablemente estás en una rama incompleta "
         "(p. ej. 'main'); el código completo está en la rama 'pruebasDS1': git checkout pruebasDS1")


# ---------- Paso 4 ----------
def setup_backend():
    info("Paso 4: carpetas y dependencias del backend")
    for sub in ("plantillas", "generados"):
        (BACKEND / "uploads" / sub).mkdir(parents=True, exist_ok=True)
    venv = BACKEND / "venv"
    py = venv / ("Scripts/python.exe" if IS_WIN else "bin/python")
    if not py.exists():
        info("  creando backend/venv")
        run([sys.executable, "-m", "venv", str(venv)], BACKEND)
    if not py.exists():
        fail("No se pudo crear el entorno virtual (en Debian/Ubuntu: apt install python3-venv).")
    req = BACKEND / "requirements.txt"
    if req.exists():
        info("  instalando requirements.txt")
        run([str(py), "-m", "pip", "install", "-q", "-r", str(req)], BACKEND)
    else:
        fail("Falta backend/requirements.txt")
    return py


# ---------- Paso 5 ----------
def setup_frontend():
    info("Paso 5: dependencias del frontend")
    if not (FRONTEND / "node_modules").exists():
        run(["npm", "install"], FRONTEND)
    else:
        info("  node_modules ya existe.")


# ---------- Paso 6 ----------
def terminate(proc):
    if proc.poll() is not None:
        return
    try:
        if IS_WIN:
            subprocess.call(["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        else:
            import signal
            os.killpg(proc.pid, signal.SIGTERM)
    except Exception:
        proc.terminate()


def start_servers(py):
    info("Paso 6: levantando servidores (Ctrl+C para detener)")
    confirm_secret_key()
    kw = {"start_new_session": True} if not IS_WIN else {}
    back = subprocess.Popen(
        [str(py), "-m", "uvicorn", "main:app", "--reload", "--port", "8000"],
        cwd=str(BACKEND), **kw)
    front = subprocess.Popen(
        ["npm", "run", "dev", "--", "--strictPort"],
        cwd=str(FRONTEND), shell=IS_WIN, **kw)
    info("  Backend: http://localhost:8000  |  Frontend: ver URL de Vite arriba")
    try:
        while True:
            for name, p in (("Backend", back), ("Frontend", front)):
                if p.poll() is not None:
                    info(f"{name} terminó con código {p.returncode}; cerrando todo.")
                    return
            time.sleep(1)
    except KeyboardInterrupt:
        info("Deteniendo servidores...")
    finally:
        terminate(back)
        terminate(front)
        for p in (back, front):
            try:
                p.wait(timeout=10)
            except Exception:
                pass


def main():
    check_tools()
    find_backend()
    ensure_env_files()
    ensure_secret_key()
    py = setup_backend()
    setup_frontend()
    start_servers(py)


if __name__ == "__main__":
    main()
