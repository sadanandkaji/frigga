import AppError from '../utils/AppError.js';

// Central error handler. Must have 4 arguments (err, req, res, next).
const errorHandler = (err, req, res, next) => {
  let status = err.statusCode || err.status || 500;
  let message = err.message || 'Internal server error';
  let details;

  // ValidationError (Mongoose) → 400 with field messages
  if (err.name === 'ValidationError') {
    status = 400;
    details = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    message = 'Validation failed';
  }

  // Duplicate key (code 11000) → 409
  if (err.code === 11000) {
    status = 409;
    message = 'Email or username already exists';
  }

  // CastError (invalid ObjectId) → 404
  if (err.name === 'CastError') {
    status = 404;
    message = 'Not found';
  }

  // AppError → its statusCode
  if (err instanceof AppError) {
    status = err.statusCode;
    message = err.message;
  }

  // Only log the stack for server errors; never leak it in the response
  if (status === 500) {
    console.error(err.stack);
    message = 'Internal server error';
  }

  const response = { error: message };
  if (details) response.details = details;

  res.status(status).json(response);
};

export default errorHandler;