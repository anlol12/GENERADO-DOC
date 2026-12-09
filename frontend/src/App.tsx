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

// Enrutador simple: lee la URL, valida sesión/rol y renderiza la página correspondiente
interface Route { path: string; search: string }

const readRoute = (): Route => ({ path: window.location.pathname, search: window.location.search });
const isPublicPath = (path: string) => path === '/' || path === '/login';
const hasSession = () => !!localStorage.getItem('token') && !!getSessionUser();

// --- Sincronización de ruta y sesión ---
export default function App() {
  const [route, setRoute] = useState<Route>(readRoute);
  // Fuerza una nueva evaluación de la sesión (token/usuario) en cada navegación o restauración desde caché.
  const [, setSessionCheck] = useState(0);

  useEffect(() => {
    const sync = () => {
      const next = readRoute();
      setRoute((prev) => (prev.path === next.path && prev.search === next.search ? prev : next));
      setSessionCheck((n) => n + 1);
    };
    // `pageshow` también se dispara al volver con Atrás/Adelante desde bfcache (la página vuelve sin recargarse).
    const onPageShow = () => {
      if (!isPublicPath(window.location.pathname) && !hasSession()) {
        document.getElementById('root')?.style.setProperty('display', 'none');
        window.location.replace('/login');
        return;
      }
      sync();
    };
    window.addEventListener('popstate', sync);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, []);

  // --- Rutas: públicas, protegidas y de administrador ---
  const { path, search } = route;
  const renderPage = (page: React.ReactNode) => <Suspense fallback={<div className="min-h-screen bg-bg-light" />} >{page}</Suspense>;
  const token = localStorage.getItem('token');
  const usuario = getSessionUser();
  const requireAdmin = () => {
    if (usuario?.rol === 'admin') return false;
    window.location.replace('/inicio');
    return true;
  };

  if (isPublicPath(path)) {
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

  // `key={search}`: si cambia `?doc=ID` (Atrás/Adelante) la vista se vuelve a montar limpia y cancela sus cargas pendientes.
  if (path === '/admin/editor') {
    if (requireAdmin()) return renderPage(<Inicio />);
    return renderPage(<AdminEditor key={search} />);
  }

  if (path === '/inicio') return renderPage(<Inicio />);
  if (path === '/mis-documentos') return renderPage(<MisDocumentos key={search} />);
  if (path === '/ayuda') return renderPage(<Ayuda />);

  return renderPage(<Login />);
}
