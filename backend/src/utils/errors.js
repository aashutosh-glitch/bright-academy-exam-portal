export class AppError extends Error {
  constructor(statusCode, code, message, details) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function notFound(message='Not found') {
  return new AppError(404, 'NOT_FOUND', message);
}

export function forbidden(message='Forbidden') {
  return new AppError(403, 'FORBIDDEN', message);
}

export function badRequest(message='Bad request', details) {
  return new AppError(400, 'BAD_REQUEST', message, details);
}
