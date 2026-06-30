import { AppError } from '../utils/errors.js';

export function errorHandler(error, request, reply) {
  request.log.error({ error }, error.message);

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
