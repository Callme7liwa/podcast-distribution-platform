import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, mkdir } from 'node:fs/promises';
import path from 'node:path';

import { Router, type Request, type Response } from 'express';

import { config } from '../config';

type ReadinessCheckName = 'ffmpeg' | 'uploads' | 'audio' | 'feed' | 'config';
type ReadinessCheckStatus = 'ok' | 'fail';
type ReadinessStatus = 'ready' | 'not ready';
type ReadinessChecks = Record<ReadinessCheckName, ReadinessCheckStatus>;

interface ReadinessResponse {
  status: ReadinessStatus;
  checks: ReadinessChecks;
}

const checkTimeoutMs = 5_000;
const readinessCheckNames: readonly ReadinessCheckName[] = [
  'ffmpeg',
  'uploads',
  'audio',
  'feed',
  'config',
];

const uploadsDirectory = path.join(process.cwd(), 'uploads');
const audioDirectory = path.join(process.cwd(), 'public', 'audio');
const publicDirectory = path.join(process.cwd(), 'public');

const withTimeout = async (check: () => Promise<void>): Promise<void> => {
  let timeout: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => {
      reject(new Error('Readiness check timed out.'));
    }, checkTimeoutMs);
    timeout.unref();
  });

  try {
    await Promise.race([check(), timeoutPromise]);
  } finally {
    if (timeout !== undefined) {
      clearTimeout(timeout);
    }
  }
};

const checkWritableDirectory = async (directory: string): Promise<void> => {
  await mkdir(directory, { recursive: true });
  await access(directory, constants.W_OK);
};

const checkFfmpeg = (): Promise<void> => {
  return new Promise<void>((resolve, reject) => {
    const ffmpeg = spawn('ffmpeg', ['-version'], {
      stdio: ['ignore', 'ignore', 'ignore'],
    });

    ffmpeg.on('error', reject);
    ffmpeg.on('close', (exitCode: number | null) => {
      if (exitCode === 0) {
        resolve();
        return;
      }

      reject(new Error('FFmpeg readiness check failed.'));
    });
  });
};

const checkConfig = (): Promise<void> => {
  if (config.isBaseUrlExamplePlaceholder) {
    return Promise.reject(new Error('BASE_URL is still set to the example placeholder.'));
  }

  return Promise.resolve();
};

const readinessChecks: Record<ReadinessCheckName, () => Promise<void>> = {
  ffmpeg: checkFfmpeg,
  uploads: () => checkWritableDirectory(uploadsDirectory),
  audio: () => checkWritableDirectory(audioDirectory),
  feed: () => checkWritableDirectory(publicDirectory),
  config: checkConfig,
};

const runReadinessCheck = async (
  name: ReadinessCheckName,
): Promise<[ReadinessCheckName, ReadinessCheckStatus]> => {
  try {
    await withTimeout(readinessChecks[name]);
    return [name, 'ok'];
  } catch {
    return [name, 'fail'];
  }
};

export const readyRouter: Router = Router();

readyRouter.get('/', async (_request: Request, response: Response<ReadinessResponse>) => {
  const settledChecks = await Promise.allSettled(
    readinessCheckNames.map((name) => runReadinessCheck(name)),
  );

  const checks = Object.fromEntries(
    readinessCheckNames.map((name): [ReadinessCheckName, ReadinessCheckStatus] => [name, 'fail']),
  ) as ReadinessChecks;

  for (const settledCheck of settledChecks) {
    if (settledCheck.status === 'fulfilled') {
      const [name, status] = settledCheck.value;
      checks[name] = status;
    }
  }

  const isReady = Object.values(checks).every((status) => status === 'ok');

  response.status(isReady ? 200 : 503).json({
    status: isReady ? 'ready' : 'not ready',
    checks,
  });
});
