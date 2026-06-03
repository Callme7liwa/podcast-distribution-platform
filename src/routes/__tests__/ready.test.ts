import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';
import { access, mkdir } from 'node:fs/promises';

import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { config } from '../../config';
import { readyRouter } from '../ready';

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();

  return {
    ...actual,
    access: vi.fn((): Promise<void> => Promise.resolve()),
    mkdir: vi.fn((): Promise<string | undefined> => Promise.resolve(undefined)),
  };
});

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:child_process')>();

  return {
    ...actual,
    spawn: vi.fn(),
  };
});

interface ReadyResponseBody {
  status: 'ready' | 'not ready';
  checks: {
    ffmpeg: 'ok' | 'fail';
    uploads: 'ok' | 'fail';
    audio: 'ok' | 'fail';
    feed: 'ok' | 'fail';
    config: 'ok' | 'fail';
  };
}

const isReadyResponseBody = (value: unknown): value is ReadyResponseBody => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<ReadyResponseBody>;

  return (
    (candidate.status === 'ready' || candidate.status === 'not ready') &&
    typeof candidate.checks === 'object'
  );
};

const createTestApp = (): express.Express => {
  const app = express();

  app.use('/api/v1/ready', readyRouter);

  return app;
};

const mockFfmpegExit = (exitCode: number): void => {
  vi.mocked(spawn).mockImplementation(() => {
    const childProcess = new EventEmitter() as ChildProcess;

    process.nextTick(() => {
      childProcess.emit('close', exitCode);
    });

    return childProcess;
  });
};

const expectReadyResponseBody = (value: unknown): ReadyResponseBody => {
  expect(isReadyResponseBody(value)).toBe(true);

  if (!isReadyResponseBody(value)) {
    throw new Error('Expected readiness response body.');
  }

  return value;
};

describe('readyRouter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    config.isBaseUrlExamplePlaceholder = false;
    vi.mocked(access).mockResolvedValue(undefined);
    vi.mocked(mkdir).mockResolvedValue(undefined);
    mockFfmpegExit(0);
  });

  it('returns 200 when all readiness checks pass', async () => {
    const app = createTestApp();

    const response = await request(app).get('/api/v1/ready');
    const responseBody = expectReadyResponseBody(response.body);

    expect(response.status).toBe(200);
    expect(responseBody).toEqual({
      status: 'ready',
      checks: {
        ffmpeg: 'ok',
        uploads: 'ok',
        audio: 'ok',
        feed: 'ok',
        config: 'ok',
      },
    });
  });

  it('returns 503 when config still uses the example base URL', async () => {
    const app = createTestApp();
    config.isBaseUrlExamplePlaceholder = true;

    const response = await request(app).get('/api/v1/ready');
    const responseBody = expectReadyResponseBody(response.body);

    expect(response.status).toBe(503);
    expect(responseBody.status).toBe('not ready');
    expect(responseBody.checks.config).toBe('fail');
  });

  it('returns 503 when FFmpeg is unavailable', async () => {
    const app = createTestApp();
    mockFfmpegExit(1);

    const response = await request(app).get('/api/v1/ready');
    const responseBody = expectReadyResponseBody(response.body);

    expect(response.status).toBe(503);
    expect(responseBody.status).toBe('not ready');
    expect(responseBody.checks.ffmpeg).toBe('fail');
  });
});
