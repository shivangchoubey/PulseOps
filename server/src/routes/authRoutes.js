import { Router } from 'express';
import { authController } from '../controllers/authController.js';
import { authenticate } from '../middleware/authenticate.js';

export function authRoutes(config) {
  const router = Router();
  const controller = authController(config);

  router.post('/register', controller.register);
  router.post('/login', controller.login);
  router.get('/me', authenticate(config), controller.me);

  return router;
}
