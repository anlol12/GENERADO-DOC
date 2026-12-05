// frontend/src/App.tsx
import { lazy, Suspense, useEffect, useState } from 'react';
const Login = lazy(() => import('./pages/Login'));
const Inicio = lazy(() => import('./pages/Inicio'));
const MisDocumentos = lazy(() => import('./pages/MisDocumentos'));
const Ayuda = lazy(() => import('./pages/Ayuda'));
const Resumen = lazy(() => import('./pages/Resumen'));
const DocumentHome = lazy(() => import('./pages/DocumentHome'));
const AdminEditor = lazy(() => import('./pages/AdminEditor'));
const Usuarios = lazy(() => import('./pages/Usuarios'));
const Reportes = lazy(() => import('./pages/Reportes'));
const Configuracion = lazy(() => import('./pages/Configuracion'));

export default function App() {
  const [path, setPath] = useState(() => window.location.pathname);

  useEffect(() => {
    const onLocationChange = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onLocationChange);
    return () => window.removeEventListener('popstate', onLocationChange);
  }, []);

  const renderPage = (page: React.ReactNode) => <Suspense fallback={<div className="min-h-screen bg-bg-light" />} >{page}</Suspense>;
  const token = localStorage.getItem('token');
  const usuarioRaw = localStorage.getItem('usuario');
  const usuario = usuarioRaw ? JSON.parse(usuarioRaw) : null;

  // 1. Login y cierre de sesión
  if (path === '/' || path === '/login') {
    localStorage.removeItem('token');
    localStorage.removeItem('usuario');
    return renderPage(<Login />);
  }

  // 2. Protección de sesión
  if (!token || !usuario) {
    window.location.replace('/login');
    return renderPage(<Login />);
  }

  // 3. Rutas exclusivas de Administrador
  if (path === '/resumen') {
    if (usuario.rol !== 'admin') {
      window.location.replace('/inicio');
      return renderPage(<Inicio />);
    }
    return renderPage(<Resumen />);
  }

  if (path === '/usuarios' || path === '/reportes' || path === '/configuracion') {
    if (usuario.rol !== 'admin') {
      window.location.replace('/inicio');
      return renderPage(<Inicio />);
    }
    if (path === '/usuarios') return renderPage(<Usuarios />);
    if (path === '/reportes') return renderPage(<Reportes />);
    return renderPage(<Configuracion />);
  }

  if (path === '/admin/documentos') {
    if (usuario.rol !== 'admin') {
      window.location.replace('/inicio');
      return renderPage(<Inicio />);
    }
    return renderPage(<DocumentHome />);
  }

  if (path === '/admin/editor') {
    if (usuario.rol !== 'admin') {
      window.location.replace('/inicio');
      return renderPage(<Inicio />);
    }
    return renderPage(<AdminEditor />);
  }

  // 4. Rutas de Usuario
  if (path === '/inicio') return renderPage(<Inicio />);
  if (path === '/mis-documentos') return renderPage(<MisDocumentos />);
  if (path === '/ayuda') return renderPage(<Ayuda />);

  return renderPage(<Login />);
}
