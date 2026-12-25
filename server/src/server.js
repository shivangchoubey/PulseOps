import { createServer } from 'node:http';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { loadEnv } from './config/env.js';

async function startServer() {
  let server;
  let shuttingDown = false;

  try {
    const config = loadEnv();

    if (config.MONGODB_URI) {
      await connectDatabase(config.MONGODB_URI);
      console.info('MongoDB connected.');
    } else {
      console.info('MONGODB_URI is not set; starting without a database connection.');
    }

    const app = createApp(config);
    server = createServer(app);

    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(config.PORT, () => {
        server.off('error', reject);
        resolve();
      });
    });

    console.info(`PulseOps API listening on port ${config.PORT}.`);

    const shutdown = (signal) => {
      if (shuttingDown) return;
      shuttingDown = true;
      console.info(`Received ${signal}; shutting down.`);

      server.close(async (error) => {
        try {
          await disconnectDatabase();
        } catch {
          console.error('MongoDB disconnect failed during shutdown.');
        }

        if (error) {
          console.error('HTTP server did not close cleanly.');
          process.exitCode = 1;
        }
      });
    };

    process.once('SIGINT', () => shutdown('SIGINT'));
    process.once('SIGTERM', () => shutdown('SIGTERM'));
  } catch {
    console.error('PulseOps API startup failed. Check environment configuration and MongoDB availability.');
    if (server?.listening) {
      server.close();
    }
    try {
      await disconnectDatabase();
    } catch {
      // Preserve the original startup failure without exposing connection details.
    }
    process.exitCode = 1;
  }
}

startServer();
