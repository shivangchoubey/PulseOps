import { Router } from 'express';
import { monitorController } from '../controllers/monitorController.js';
import { authenticate } from '../middleware/authenticate.js';
import { incidentController } from '../controllers/incidentController.js';

export function monitorRoutes(config) {
  const router = Router();
  router.use(authenticate(config));
  router.get('/', monitorController.list);
  router.post('/', monitorController.create);
  router.get('/:id/incidents', incidentController.listForMonitor);
  router.get('/:id/checks', monitorController.checks);
  router.get('/:id', monitorController.get);
  router.patch('/:id', monitorController.update);
  router.delete('/:id', monitorController.remove);
  router.post('/:id/pause', monitorController.pause);
  router.post('/:id/resume', monitorController.resume);
  return router;
}
