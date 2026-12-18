// Central error handler. Must have 4 arguments (err, req, res, next).
const errorHandler = (err, req, res, next) => {
  console.error(err.stack);
  const status = err.statusCode || err.status || 500;
  res.status(status).json({
    error: err.message || 'Internal server error',
  });
};

export default errorHandler;
