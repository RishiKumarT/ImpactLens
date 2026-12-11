import { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeApiError } from '../api/http.js';

export function useResource(load) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const active = useRef(false);
  const request = useRef(null);

  const refresh = useCallback(async () => {
    if (!active.current) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setState((current) => ({ ...current, loading: true, error: null }));

    try {
      const data = await load(controller.signal);
      if (!controller.signal.aborted) setState({ data, error: null, loading: false });
    } catch (error) {
      if (controller.signal.aborted) return;
      const failure = normalizeApiError(error);
      setState((current) => ({
        data: failure.status === 404 || failure.status === 400 ? null : current.data,
        error: failure,
        loading: false,
      }));
    }
  }, [load]);

  useEffect(() => {
    active.current = true;
    void refresh();
    return () => {
      active.current = false;
      request.current?.abort();
    };
  }, [refresh]);

  return { ...state, refresh };
}
