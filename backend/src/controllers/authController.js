import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import AppError from '../utils/AppError.js';

const register = async (req, res) => {
  const { username, email, password } = req.body;

  // Create user (password will be hashed by pre-save hook)
  const user = await User.create({ username, email, password });

  // Generate token
  const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
    expiresIn: '7d',
  });

  res.status(201).json({
    message: 'User registered successfully',
    token,
    user: {
      id: user._id,
      username: user.username,
      email: user.email,
    },
  });
};

const login = async (req, res) => {
  const { email, password } = req.body;

  // Find user by lowercased email
  const user = await User.findOne({ email });
  if (!user) {
    throw new AppError('Invalid email or password', 401);
  }

  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) {
    throw new AppError('Invalid email or password', 401);
  }

  // Generate token
  const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
    expiresIn: '7d',
  });

  res.json({
    message: 'Login successful',
    token,
    user: {
      id: user._id,
      username: user.username,
      email: user.email,
    },
  });
};

const me = async (req, res) => {
  const user = await User.findById(req.user.id).select('-password -__v');
  if (!user) {
    throw new AppError('User not found', 404);
  }

  res.json({
    user,
  });
};

export { register, login, me };
