import express from 'express';
import { body, query } from 'express-validator';
import {
  list,
  create,
  getOne,
  update,
  setActive,
  remove,
} from '../controllers/monitorController.js';
import { getChecks, getIncidents, getStats, loadMonitor } from '../controllers/statsController.js';
import auth from '../middleware/auth.js';
import validate from '../middleware/validate.js';

const router = express.Router();

router.use(auth);

const createRules = [
  body('name').trim().isLength({ min: 1, max: 100 }).withMessage('Name must be between 1 and 100 characters'),
  body('url').isURL({ require_protocol: true, protocols: ['http', 'https'] }).withMessage('URL must be a valid http or https URL'),
  body('interval').isInt({ min: 60, max: 86400 }).toInt().withMessage('Interval must be an integer between 60 and 86400 seconds'),
];

const updateRules = [
  body('name').optional().trim().isLength({ min: 1, max: 100 }).withMessage('Name must be between 1 and 100 characters'),
  body('url').optional().isURL({ require_protocol: true, protocols: ['http', 'https'] }).withMessage('URL must be a valid http or https URL'),
  body('interval').optional().isInt({ min: 60, max: 86400 }).toInt().withMessage('Interval must be an integer between 60 and 86400 seconds'),
  body().custom((value, { req }) => {
    const { name, url, interval } = req.body;
    if (name === undefined && url === undefined && interval === undefined) {
      throw new Error('At least one of name, url or interval must be provided');
    }
    return true;
  }).withMessage('At least one of name, url or interval must be provided'),
];

const setActiveRules = [
  body('isActive').isBoolean().toBoolean().withMessage('isActive must be a boolean'),
];

router.get('/', list);
router.post('/', createRules, validate, create);
router.get('/:id', getOne);
router.put('/:id', updateRules, validate, update);
router.patch('/:id/active', setActiveRules, validate, setActive);
router.delete('/:id', remove);

// Stats endpoints - load monitor first
router.get('/:id/checks', query('limit').optional().isInt({ min: 1, max: 500 }).toInt().withMessage('Limit must be an integer between 1 and 500'), validate, loadMonitor, getChecks);
router.get('/:id/incidents', loadMonitor, getIncidents);
router.get('/:id/stats', loadMonitor, getStats);

export default router;
