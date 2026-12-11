import axios from 'axios';

export const http = axios.create({
  baseURL: import.meta.env?.VITE_API_URL || 'http://127.0.0.1:3000',
  timeout: 8000,
});

const graphMessages = {
  GRAPH_WRITE_CONFLICT: 'The architecture may have changed. Review the latest project and retry when ready.',
  DUPLICATE_DEPENDENCY: 'This source already depends on the selected target.',
  SELF_DEPENDENCY: 'Choose a different target. A component cannot depend on itself.',
};

export function normalizeApiError(error) {
  const status = error.response?.status;
  const backend = error.response?.data?.error;
  const code = typeof backend?.code === 'string' ? backend.code : status ? 'HTTP_ERROR' : 'NETWORK_ERROR';
  const details = Array.isArray(backend?.details) ? backend.details : [];
  let message;
  if (!status) message = 'Could not reach the ImpactLens API. Check that the server is running and try again.';
  else if (status >= 500) message = 'The server could not complete the request. Try again in a moment.';
  else message = Object.hasOwn(graphMessages, code) ? graphMessages[code] : backend?.message;
  return { status, code, details, message: message || 'The request could not be completed. Try again.' };
}

export function unwrapResponse(response) {
  return response.status === 204 ? undefined : response.data?.data;
}

export const projectPath = (id) => `/api/projects/${encodeURIComponent(id)}`;

export async function getHealth(signal) {
  const { data } = await http.get('/api/health', { signal });
  return data;
}
