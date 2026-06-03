import { randomUUID } from 'node:crypto';

import type { NextFunction, Request, Response } from 'express';

import { logger } from '../logger';

const getDurationMs = (startedAt: bigint): number => {
  const elapsedNanoseconds = process.hrtime.bigint() - startedAt;

  return Math.round((Number(elapsedNanoseconds) / 1_000_000) * 100) / 100;
};

export const requestLogger = (request: Request, response: Response, next: NextFunction): void => {
  const requestId = randomUUID();
  const startedAt = process.hrtime.bigint();
  const url = request.originalUrl;

  request.requestId = requestId;

  logger.info(
    {
      requestId,
      method: request.method,
      url,
    },
    'Request started',
  );

  response.on('finish', () => {
    logger.info(
      {
        requestId,
        method: request.method,
        url,
        statusCode: response.statusCode,
        durationMs: getDurationMs(startedAt),
      },
      'Request completed',
    );
  });

  next();
};
