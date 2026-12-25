export function notFoundHandler(req, res, next) {
  const error = new Error('Route not found');
  error.statusCode = 404;
  next(error);
}

export function errorHandler(error, req, res, _next) {
  const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;

  // Keep logs free of headers, request bodies, URLs with credentials, and raw errors.
  console.error('Request failed', {
    method: req.method,
    path: req.path,
    statusCode,
  });

  res.status(statusCode).json({
    error: {
      code: statusCode === 404 ? 'NOT_FOUND' : 'INTERNAL_SERVER_ERROR',
      message: statusCode === 404 ? 'Route not found.' : 'An unexpected error occurred.',
    },
  });
}
