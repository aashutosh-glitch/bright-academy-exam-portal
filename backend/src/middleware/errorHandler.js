import { AppError } from '../utils/errors.js';

export function errorHandler(error, request, reply) {
  const dependencyCode = error.code || error.errorCode;
  if (['P1001', 'P1002', 'P1017', 'P2024', 'P2028', 'P2034', 'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT'].includes(dependencyCode) ||
      error.name === 'MaxRetriesPerRequestError' ||
      /^(?:Command timed out|Connection is closed\.|Stream isn't writeable and enableOfflineQueue options is false|OOM command not allowed)/.test(error.message || '')) {
    request.log.warn({ code: dependencyCode || 'DEPENDENCY_UNAVAILABLE' }, 'Request dependency unavailable');
    return reply.status(503).header('Retry-After', '1').send({
      error: { code: 'SERVICE_UNAVAILABLE', message: 'The service is temporarily unavailable. Please retry.', requestId: request.id }
    });
  }
  const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
  const code = typeof error.code === 'string' && /^[A-Z][A-Z0-9_]{1,40}$/.test(error.code)
    ? error.code
    : 'UNEXPECTED_ERROR';
  if (statusCode >= 500) request.log.error({ statusCode, code }, 'Request failed');

  if (error instanceof AppError) {
    return reply.status(error.statusCode).send({
      error: {
        code: error.code,
        message: error.message,
        details: error.details,
        requestId: request.id
      }
    });
  }

  if (error.statusCode && error.statusCode < 500) {
    return reply.status(error.statusCode).send({
      error: {
        code: error.code || 'BAD_REQUEST',
        message: error.message,
        requestId: request.id
      }
    });
  }

  return reply.status(500).send({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Unexpected server error',
      requestId: request.id
    }
  });
}
