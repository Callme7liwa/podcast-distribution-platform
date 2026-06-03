import { timingSafeEqual } from 'node:crypto';

import type { NextFunction, Request, Response } from 'express';

import { config } from '../config';
import { logger } from '../logger';

interface UnauthorizedResponse {
  success: false;
  error: {
    code: 'UNAUTHORIZED';
    message: 'Invalid or missing API key';
  };
}

if (config.apiKey === undefined) {
  logger.warn('API_KEY is not set — upload endpoint is unprotected');
}

const isValidApiKey = (candidate: string): boolean => {
  if (config.apiKey === undefined) {
    return true;
  }

  const expected = Buffer.from(config.apiKey);
  const received = Buffer.from(candidate);

  return expected.length === received.length && timingSafeEqual(expected, received);
};

export const apiKeyAuth = (
  request: Request,
  response: Response<UnauthorizedResponse>,
  next: NextFunction,
): void => {
  if (config.apiKey === undefined) {
    next();
    return;
  }

  const apiKey = request.header('x-api-key');

  if (apiKey !== undefined && isValidApiKey(apiKey)) {
    next();
    return;
  }

  response.status(401).json({
    success: false,
    error: {
      code: 'UNAUTHORIZED',
      message: 'Invalid or missing API key',
    },
  });
};
