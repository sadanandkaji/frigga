import express from 'express';
import auth from '../middleware/auth.js';
import { getDashboard } from '../controllers/statsController.js';

const router = express.Router();

router.use(auth);

router.get('/', getDashboard);

export default router;