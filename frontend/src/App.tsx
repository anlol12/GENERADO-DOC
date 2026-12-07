import { lazy, Suspense, useEffect, useState } from 'react';
import { getSessionUser, logout } from './utils/session';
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
  const usuario = getSessionUser();
  const requireAdmin = () => {
    if (usuario?.rol === 'admin') return false;
    window.location.replace('/inicio');
    return true;
  };

  if (path === '/' || path === '/login') {
    if (token || usuario) logout();
    return renderPage(<Login />);
  }

  if (!token || !usuario) {
    window.location.replace('/login');
    return renderPage(<Login />);
  }

  if (path === '/resumen') {
    if (requireAdmin()) return renderPage(<Inicio />);
    return renderPage(<Resumen />);
  }

  if (path === '/usuarios' || path === '/reportes' || path === '/configuracion') {
    if (requireAdmin()) return renderPage(<Inicio />);
    if (path === '/usuarios') return renderPage(<Usuarios />);
    if (path === '/reportes') return renderPage(<Reportes />);
    return renderPage(<Configuracion />);
  }

  if (path === '/admin/documentos') {
    if (requireAdmin()) return renderPage(<Inicio />);
    return renderPage(<DocumentHome />);
  }

  if (path === '/admin/editor') {
    if (requireAdmin()) return renderPage(<Inicio />);
    return renderPage(<AdminEditor />);
  }

  if (path === '/inicio') return renderPage(<Inicio />);
  if (path === '/mis-documentos') return renderPage(<MisDocumentos />);
  if (path === '/ayuda') return renderPage(<Ayuda />);

  return renderPage(<Login />);
}
