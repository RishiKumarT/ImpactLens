import { useEffect, useState } from 'react';
import { normalizeApiError } from '../../api/http.js';
import { ArchitectureResponseError } from './graph-model.js';

// The loader identity represents the graph snapshot and, for impact, the selection.
export function useArchitectureRead(load) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();

    async function fetchResult() {
      try {
        const data = await load(controller.signal);
        if (!controller.signal.aborted) setResult({ load, attempt, data, lastData: data });
      } catch (error) {
        if (controller.signal.aborted) return;
        const failure = error instanceof ArchitectureResponseError ? { message: error.message, code: error.code } : normalizeApiError(error);
        setResult((previous) => ({ load, attempt, error: failure, lastData: previous?.lastData }));
      }
    }

    void fetchResult();
    return () => controller.abort();
  }, [load, attempt]);

  const current = load && result?.load === load && result.attempt === attempt ? result : null;
  return {
    data: current?.data, lastData: result?.lastData, error: current?.error,
    loading: Boolean(load && !current), retry: () => setAttempt((n) => n + 1),
  };
}
