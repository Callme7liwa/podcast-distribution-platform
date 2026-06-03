import express, { type Response } from 'express';
import path from 'node:path';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';

import { config } from './config';
import { episodeRepository, storageService } from './container';
import { apiKeyAuth } from './middleware/apiKeyAuth';
import { uploadRateLimiter } from './middleware/rateLimiter';
import { requestLogger } from './middleware/requestLogger';
import { healthRouter } from './routes/health';
import { readyRouter } from './routes/ready';
import { createUploadRouter } from './routes/upload';
import { swaggerSpec } from './swagger';

interface ForbiddenResponse {
  success: false;
  error: {
    code: 'FORBIDDEN';
    message: 'Access denied';
  };
}

export const app = express();

app.locals.config = config;

app.set('trust proxy', 1);
app.use(helmet());
app.use(requestLogger);
app.use(express.json());
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get(/^\/uploads\/.*$/, (_request, response: Response<ForbiddenResponse>) => {
  response.status(403).json({
    success: false,
    error: {
      code: 'FORBIDDEN',
      message: 'Access denied',
    },
  });
});
app.use('/audio', express.static(path.join(process.cwd(), 'public', 'audio')));
app.use(express.static(path.join(process.cwd(), 'public')));
app.use('/api/v1/health', healthRouter);
app.use('/api/v1/ready', readyRouter);
app.use(
  '/api/v1/upload',
  uploadRateLimiter,
  apiKeyAuth,
  createUploadRouter(storageService, episodeRepository),
);
