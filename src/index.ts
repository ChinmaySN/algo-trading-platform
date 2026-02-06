import { buildApp } from './app';
import { env } from './config/env';
import { connectDb, disconnectDb } from './infra/db/prisma';

const PORT = env.PORT;
const HOST = '0.0.0.0';

const appInstance = buildApp();

const start = async () => {
  try {
    // Connect to database
    await connectDb(appInstance.log);

    // Start server
    await appInstance.listen({ port: PORT, host: HOST });
    appInstance.log.info(`Server listening on ${HOST}:${PORT}`);
  } catch (err) {
    appInstance.log.error(err);
    process.exit(1);
  }
};

// Graceful shutdown handlers
const shutdown = async (signal: string) => {
  appInstance.log.info(`${signal} received, closing server gracefully`);

  try {
    // Disconnect from database first
    await disconnectDb(appInstance.log);

    // Close server
    await appInstance.close();
    appInstance.log.info('Server closed');
    process.exit(0);
  } catch (err) {
    appInstance.log.error(err, 'Error during shutdown');
    process.exit(1);
  }
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start();
