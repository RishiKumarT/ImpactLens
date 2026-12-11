import axios from 'axios';
import { useEffect, useState } from 'react';

const apiUrl = import.meta.env.VITE_API_URL || 'http://127.0.0.1:3000';
const messages = {
  checking: 'Checking the API and MongoDB…',
  connected: 'API and MongoDB connected.',
  databaseOffline: 'The API responded, but MongoDB is unavailable.',
  apiOffline: 'Unable to reach the ImpactLens API.',
  unexpected: 'The API returned an unexpected health response.',
};

export default function App() {
  const [status, setStatus] = useState('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function checkHealth() {
      try {
        const { data } = await axios.get('/api/health', {
          baseURL: apiUrl,
          signal: controller.signal,
          timeout: 8000,
        });
        if (!controller.signal.aborted) {
          const healthy = data?.status === 'ok' && data.mongodb === 'connected';
          setStatus(healthy ? 'connected' : 'unexpected');
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          const down = error.response?.status === 503 && error.response?.data?.mongodb === 'disconnected';
          setStatus(down ? 'databaseOffline' : 'apiOffline');
        }
      }
    }

    void checkHealth();
    return () => controller.abort();
  }, [attempt]);

  function retry() {
    setStatus('checking');
    setAttempt((current) => current + 1);
  }

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-16 text-slate-100 sm:py-24">
      <div className="mx-auto max-w-xl">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">ImpactLens</h1>
        <p className="mt-3 text-lg text-slate-300">Software Dependency &amp; Change Impact Analyzer</p>

        <section className="mt-10 rounded-xl border border-slate-800 bg-slate-900 p-6" aria-labelledby="health-heading">
          <h2 id="health-heading" className="font-medium">Connection status</h2>
          <p className="mt-2 text-sm text-slate-300" role="status">{messages[status]}</p>
          <button
            className="mt-5 rounded-md bg-cyan-300 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300 disabled:opacity-50"
            disabled={status === 'checking'}
            onClick={retry}
            type="button"
          >
            Check again
          </button>
        </section>
      </div>
    </main>
  );
}
