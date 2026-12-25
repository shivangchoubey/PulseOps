import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { getDatabaseStatus } from './config/database.js';
import { authRoutes } from './routes/authRoutes.js';
import { monitorRoutes } from './routes/monitorRoutes.js';
import { incidentRoutes } from './routes/incidentRoutes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

export function createApp(config) {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: config.CORS_ORIGIN }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'pulseops-api',
      database: getDatabaseStatus(Boolean(config.MONGODB_URI)),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes(config));
  app.use('/api/monitors', monitorRoutes(config));
  app.use('/api/incidents', incidentRoutes(config));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
