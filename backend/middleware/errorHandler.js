// Only deliberately constructed HTTP errors may expose their own message.
class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  let status = 500;
  let message = 'Internal server error';

  if (err instanceof HttpError && err.statusCode >= 400 && err.statusCode < 500) {
    status = err.statusCode;
    message = err.message;
  } else if (err.name === 'ValidationError' || err.name === 'CastError' ||
             err.name === 'StrictModeError') {
    status = 400;
    message = 'Invalid request data';
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Invalid JSON request body';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Request body is too large';
  } else if (err.code === 11000) {
    status = 400;
    message = 'A record with these values already exists';
  }

  // Keep diagnostic details on the server, never in the HTTP response.
  if (status === 500) console.error('Unexpected API error:', err);
  return res.status(status).json({ error: message });
}

module.exports = { HttpError, errorHandler };
