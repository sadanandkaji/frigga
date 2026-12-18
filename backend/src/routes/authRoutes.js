import express from 'express';
import { body } from 'express-validator';
import { register, login, me } from '../controllers/authController.js';
import auth from '../middleware/auth.js';
import validate from '../middleware/validate.js';

const router = express.Router();

const registerRules = [
  body('username').trim().isLength({ min: 3, max: 30 }),
  body('email').isEmail().normalizeEmail(),
  body('password').isLength({ min: 8 }),
];

const loginRules = [
  body('email').isEmail().normalizeEmail(),
  body('password').not().isEmpty(),
];

router.post('/register', registerRules, validate, register);
router.post('/login', loginRules, validate, login);
router.get('/me', auth, me);

export default router;