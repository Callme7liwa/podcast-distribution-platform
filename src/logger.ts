import pino from 'pino';

import { config } from './config';

const loggerOptions: pino.LoggerOptions = {
  level: config.logLevel,
};

const prettyTransport =
  config.nodeEnv === 'production'
    ? undefined
    : pino.transport({
        target: 'pino-pretty',
        options: {
          colorize: true,
          ignore: 'pid,hostname',
          translateTime: 'SYS:standard',
        },
      });

export const logger =
  prettyTransport === undefined ? pino(loggerOptions) : pino(loggerOptions, prettyTransport);

if (config.isBaseUrlExamplePlaceholder) {
  logger.warn('BASE_URL is set to the example placeholder — update it in .env');
}
