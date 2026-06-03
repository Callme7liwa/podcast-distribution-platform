import { Router, type Request, type Response } from 'express';

interface HealthResponse {
  status: 'ok';
  timestamp: string;
  uptime: number;
}

export const healthRouter: Router = Router();

healthRouter.get('/', (_request: Request, response: Response<HealthResponse>) => {
  response.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});
