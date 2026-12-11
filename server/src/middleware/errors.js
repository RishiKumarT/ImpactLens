import { AppError } from '../errors/app-error.js';

export function notFound(_request, _response, next) {
  next(new AppError(404, 'ROUTE_NOT_FOUND', 'Route not found.'));
}

export function handleError(error, _request, response, next) {
  if (response.headersSent) return next(error);

  if (error instanceof AppError) {
    const { status, code, message, details } = error;
    return response.status(status).json({ error: { code, message, details } });
  }

  // The Express router sets both status fields and replaces the message when parameter decoding fails.
  if (error instanceof URIError && error.status === 400 && error.statusCode === 400
    && error.message.startsWith('Failed to decode param ')) {
    return response.status(400).json({
      error: { code: 'INVALID_URL_ENCODING', message: 'A URL parameter contains invalid encoding.' },
    });
  }

  if (error.type === 'entity.parse.failed') {
    return response.status(400).json({
      error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON.' },
    });
  }

  if (error.type === 'entity.too.large') {
    return response.status(413).json({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 16 KB.' },
    });
  }

  if (error.type === 'charset.unsupported' || error.type === 'encoding.unsupported') {
    return response.status(415).json({
      error: { code: 'UNSUPPORTED_ENCODING', message: 'Request body uses an unsupported encoding.' },
    });
  }

  console.error('Unexpected request error.');
  return response.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
  });
}
