import { useCallback, useEffect, useState } from 'react';

export function usePendingRequests<T>(
  fetchRequests: () => Promise<T[]>,
  resolveRequest: (id: number, aprobar: boolean) => Promise<unknown>,
) {
  const [requests, setRequests] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [resolvingId, setResolvingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try { setRequests(await fetchRequests()); }
    catch (err) { setError(err instanceof Error ? err.message : 'No se pudieron cargar las solicitudes.'); }
    finally { setLoading(false); }
  }, [fetchRequests]);

  useEffect(() => {
    void load();
    const refresh = () => { void fetchRequests().then(setRequests).catch(() => undefined); };
    const timer = window.setInterval(refresh, 20000);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [fetchRequests, load]);

  const resolve = async (id: number, aprobar: boolean) => {
    setResolvingId(id);
    setError('');
    try { await resolveRequest(id, aprobar); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : 'No se pudo resolver la solicitud.'); }
    finally { setResolvingId(null); }
  };

  return { requests, loading, error, resolvingId, resolve };
}
