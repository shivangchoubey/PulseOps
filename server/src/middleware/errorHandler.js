export function notFoundHandler(req, res, next) {
  const error = new Error('Route not found');
  error.statusCode = 404;
  next(error);
}

export function errorHandler(error, req, res, _next) {
  let statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
  let code = error.code || (statusCode === 404 ? 'NOT_FOUND' : 'INTERNAL_SERVER_ERROR');
  let message = error.expose ? error.message : 'An unexpected error occurred.';

  if (error.name === 'ZodError') {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = 'Request validation failed.';
  } else if (error.name === 'ValidationError' || error.type === 'entity.parse.failed') {
    statusCode = 400;
    code = 'INVALID_REQUEST';
    message = 'Request data is invalid.';
  } else if (error.code === 11000 && error.keyPattern?.email) {
    statusCode = 409;
    code = 'CONFLICT';
    message = 'A record with these details already exists.';
  }

  if (statusCode === 404 && !error.expose) message = 'Route not found.';

  // Keep logs free of headers, request bodies, URLs with credentials, and raw errors.
  console.error('Request failed', {
    method: req.method,
    path: req.path,
    statusCode,
  });

  res.status(statusCode).json({
    error: {
      code,
      message,
    },
  });
}
