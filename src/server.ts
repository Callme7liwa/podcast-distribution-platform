import { app } from './app';
import { config } from './config';
import { logger } from './logger';

const server = app.listen(config.port, () => {
  logger.info(
    {
      baseUrl: config.baseUrl,
      port: config.port,
    },
    'Podcast distribution server started',
  );
});

let isShuttingDown = false;

const shutdownGracefully = (signal: NodeJS.Signals): void => {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;

  logger.info({ signal }, 'Shutting down gracefully');

  const forceShutdownTimeout = setTimeout(() => {
    logger.error({ signal }, 'Graceful shutdown timed out');
    process.exit(1);
  }, 10_000);
  forceShutdownTimeout.unref();

  server.close((error?: Error) => {
    clearTimeout(forceShutdownTimeout);

    if (error !== undefined) {
      logger.error({ err: error, signal }, 'HTTP server failed to close cleanly');
      process.exit(1);
      return;
    }

    process.exit(0);
  });
};

process.on('SIGTERM', shutdownGracefully);
process.on('SIGINT', shutdownGracefully);
