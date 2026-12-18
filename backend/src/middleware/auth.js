import jwt from 'jsonwebtoken';
import AppError from '../utils/AppError.js';

const auth = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError('Not authenticated', 401));
  }

  const token = authHeader.split(' ')[1];

  if (!token) {
    return next(new AppError('Not authenticated', 401));
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.user = { id: payload.id };
    next();
  } catch (err) {
    return next(new AppError('Invalid or expired token', 401));
  }
};

export default auth;