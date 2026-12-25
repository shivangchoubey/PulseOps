import { Router } from 'express';
import { incidentController } from '../controllers/incidentController.js';
import { authenticate } from '../middleware/authenticate.js';

export function incidentRoutes(config) {
  const router = Router();
  router.use(authenticate(config));
  router.get('/', incidentController.list);
  router.get('/:id', incidentController.get);
  return router;
}
