import { createServer } from 'http';
import { prisma } from './database.js';
import { logger } from './utils/logger.js';
import { validateJwtConfiguration } from './utils/jwt.js';
import { loadConfig } from './utils/config.js';
import { runDataRetentionCleanup } from './utils/dataRetention.js';
import app from './app.js';
import { closeRateLimitStore } from './utils/rateLimitStore.js';

let config;
try {
  config = loadConfig();
  validateJwtConfiguration();
} catch (error) {
  logger.fatal({ err: error }, 'Invalid application configuration');
  process.exit(1);
}

const httpServer = createServer(app);
httpServer.requestTimeout = 30_000;
httpServer.headersTimeout = 31_000;
httpServer.keepAliveTimeout = 65_000;

const runCleanup = () => {
  runDataRetentionCleanup({ auditLogRetentionDays: config.AUDIT_LOG_RETENTION_DAYS })
    .then((counts) => logger.info({ counts }, 'Data retention cleanup completed'))
    .catch((error) => logger.error({ err: error }, 'Data retention cleanup failed'));
};
const cleanupTimer = setInterval(
  runCleanup,
  config.DATA_CLEANUP_INTERVAL_HOURS * 60 * 60 * 1000
);
cleanupTimer.unref();

const PORT = config.PORT;
httpServer.listen(PORT, () => {
  logger.info({ port: PORT }, 'PollWave server started');
  runCleanup();
});

let shuttingDown = false;

const shutdown = (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;

  clearInterval(cleanupTimer);
  logger.info({ signal }, 'Shutting down gracefully');
  const forceShutdown = setTimeout(() => {
    logger.fatal('Graceful shutdown timed out; forcing exit');
    process.exit(1);
  }, 10_000);
  forceShutdown.unref();

  httpServer.close(async (error) => {
    clearTimeout(forceShutdown);

    if (error) {
      logger.error({ err: error }, 'Failed to close HTTP server during shutdown');
      process.exit(1);
      return;
    }

    try {
      await prisma.$disconnect();
      await closeRateLimitStore();
    } catch (error) {
      logger.error({ err: error }, 'Failed to disconnect Prisma during shutdown');
      process.exit(1);
    }
  });
};

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));