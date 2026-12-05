export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  let error = err;
  if (!(err instanceof ApiError)) {
    if (err.type === 'entity.parse.failed') {
      error = new ApiError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
    } else if (err.type === 'entity.too.large') {
      error = new ApiError(413, 'BODY_TOO_LARGE', 'Request body is too large.');
    } else {
      error = new ApiError(500, 'INTERNAL_ERROR', 'An unexpected error occurred.');
    }
  }
  if (error.status >= 500) {
    req.app.locals.logger.error({ requestId: req.id, code: error.code, errorType: err.name }, 'Request failed');
  }
  res.status(error.status).json({
    success: false,
    error: { code: error.code, message: error.message, details: error.details }
  });
}
