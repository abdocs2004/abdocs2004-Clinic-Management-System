import mongoose from 'mongoose';

export function errorHandler(error, req, res, next) {
  let status = error.statusCode || error.status || 500;
  let message = error.message || 'Internal server error';

  if (error instanceof mongoose.Error.ValidationError) {
    status = 400;
    message = Object.values(error.errors).map((item) => item.message).join(', ');
  }
  if (error.code === 11000) {
    status = 409;
    message = 'A record with this value already exists';
  }
  if (error.name === 'CastError') {
    status = 400;
    message = 'Invalid resource identifier';
  }
  // Malformed JSON bodies are thrown by express.json() as a SyntaxError
  // with `.status === 400` and `.type === 'entity.parse.failed'`.
  if (error.type === 'entity.parse.failed') {
    status = 400;
    message = 'Malformed JSON in request body';
  }
  if (error.code === 'LIMIT_FILE_SIZE') {
    status = 413;
    message = 'حجم الملف يتجاوز الحد المسموح';
  }

  if (status >= 500) console.error(error);
  res.status(status).json({
    success: false,
    error: message,
    ...(error.code ? { code: error.code } : {}),
    ...(error.details !== undefined ? { details: error.details } : {})
  });
}
