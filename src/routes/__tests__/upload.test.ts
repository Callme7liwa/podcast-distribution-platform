import { unlink, writeFile } from 'node:fs/promises';

import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createUploadRouter } from '../upload';
import {
  AudioExtractionError,
  extractAudio,
  getAudioDuration,
} from '../../services/audioExtractor';
import { config } from '../../config';
import { apiKeyAuth } from '../../middleware/apiKeyAuth';
import type { EpisodeRepository } from '../../repositories/episodeRepository';
import type { StorageService } from '../../services/storage';

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();

  return {
    ...actual,
    unlink: vi.fn(actual.unlink),
  };
});

vi.mock('../../services/audioExtractor', () => {
  class AudioExtractionError extends Error {
    readonly code = 'FFMPEG_FAILED';
  }

  return {
    AudioExtractionError,
    extractAudio: vi.fn(),
    getAudioDuration: vi.fn(),
  };
});

const testApiKey = 'test-api-key';

const createStorageService = (): StorageService => {
  return {
    saveFile: vi.fn((_localPath: string, destPath: string): Promise<string> => {
      return Promise.resolve(destPath);
    }),
  };
};

const createPassthroughStorageService = (): StorageService => {
  return {
    saveFile: vi.fn((localPath: string): Promise<string> => {
      return Promise.resolve(localPath);
    }),
  };
};

const createEpisodeRepository = (): EpisodeRepository => {
  return {
    addEpisode: vi.fn((): Promise<void> => {
      return Promise.resolve();
    }),
  };
};

interface UploadSuccessBody {
  success: true;
  title: string;
  description: string;
  audioUrl: string;
  feedUrl: string;
  processingTimeMs: number;
}

const isUploadSuccessBody = (value: unknown): value is UploadSuccessBody => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<UploadSuccessBody>;

  return (
    candidate.success === true &&
    typeof candidate.title === 'string' &&
    typeof candidate.description === 'string' &&
    typeof candidate.audioUrl === 'string' &&
    typeof candidate.feedUrl === 'string' &&
    typeof candidate.processingTimeMs === 'number'
  );
};

const createTestApp = (storageService: StorageService): express.Express => {
  const app = express();
  const episodeRepository = createEpisodeRepository();

  app.use((request, _response, next): void => {
    request.requestId = 'test-request-id';
    next();
  });
  app.use(createUploadRouter(storageService, episodeRepository));

  return app;
};

const createAuthenticatedTestApp = (
  storageService: StorageService,
  episodeRepository: EpisodeRepository = createEpisodeRepository(),
): express.Express => {
  const app = express();

  app.use((request, _response, next): void => {
    request.requestId = 'test-request-id';
    next();
  });
  app.use(apiKeyAuth);
  app.use(createUploadRouter(storageService, episodeRepository));

  return app;
};

const mockSuccessfulExtraction = (): void => {
  vi.mocked(extractAudio).mockImplementation(async ({ outputPath }) => {
    await writeFile(outputPath, 'podcast audio bytes');

    return outputPath;
  });
  vi.mocked(getAudioDuration).mockResolvedValue(65);
};

describe('createUploadRouter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    config.apiKey = testApiKey;
  });

  it('returns 400 when no file is provided', async () => {
    const storageService = createStorageService();
    const app = createTestApp(storageService);

    const response = await request(app).post('/');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      success: false,
      error: {
        code: 'MISSING_FILE',
        message: 'No MP4 file was uploaded.',
      },
    });
    expect(extractAudio).not.toHaveBeenCalled();
    expect(getAudioDuration).not.toHaveBeenCalled();
  });

  it('returns 415 when a non-MP4 file is uploaded', async () => {
    const storageService = createStorageService();
    const app = createTestApp(storageService);

    const response = await request(app).post('/').attach('file', Buffer.from('not an mp4'), {
      filename: 'episode.txt',
      contentType: 'text/plain',
    });

    expect(response.status).toBe(415);
    expect(response.body).toEqual({
      success: false,
      error: {
        code: 'INVALID_FILE_TYPE',
        message: 'Only MP4 uploads are supported.',
      },
    });
    expect(extractAudio).not.toHaveBeenCalled();
    expect(getAudioDuration).not.toHaveBeenCalled();
  });

  it('returns 200 with upload details when processing succeeds', async () => {
    const storageService = createPassthroughStorageService();
    const addEpisode = vi.fn((): Promise<void> => {
      return Promise.resolve();
    });
    const episodeRepository: EpisodeRepository = {
      addEpisode,
    };
    const app = createAuthenticatedTestApp(storageService, episodeRepository);
    mockSuccessfulExtraction();

    const response = await request(app)
      .post('/')
      .set('x-api-key', testApiKey)
      .attach('file', Buffer.from('fake mp4 bytes'), {
        filename: 'episode.mp4',
        contentType: 'video/mp4',
      });

    expect(response.status).toBe(200);
    const responseBody: unknown = response.body;

    expect(isUploadSuccessBody(responseBody)).toBe(true);

    if (!isUploadSuccessBody(responseBody)) {
      throw new Error('Expected a successful upload response body.');
    }

    expect(responseBody.success).toBe(true);
    expect(responseBody.title).toBe('episode');
    expect(responseBody.description).toBe('Episode generated from episode.mp4.');
    expect(responseBody.audioUrl).toMatch(/^http:\/\/localhost:3000\/audio\/\d+-episode\.mp3$/);
    expect(responseBody.feedUrl).toBe('http://localhost:3000/feed.xml');
    expect(Number.isFinite(responseBody.processingTimeMs)).toBe(true);
    expect(extractAudio).toHaveBeenCalledOnce();
    expect(getAudioDuration).toHaveBeenCalledOnce();
    expect(addEpisode).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'episode',
        description: 'Episode generated from episode.mp4.',
      }),
    );
  });

  it('uses title and description form fields when provided', async () => {
    const storageService = createPassthroughStorageService();
    const addEpisode = vi.fn((): Promise<void> => {
      return Promise.resolve();
    });
    const episodeRepository: EpisodeRepository = {
      addEpisode,
    };
    const app = createAuthenticatedTestApp(storageService, episodeRepository);
    mockSuccessfulExtraction();

    const response = await request(app)
      .post('/')
      .set('x-api-key', testApiKey)
      .field('title', 'Custom Episode Title')
      .field('description', 'Custom episode description.')
      .attach('file', Buffer.from('fake mp4 bytes'), {
        filename: 'episode.mp4',
        contentType: 'video/mp4',
      });

    expect(response.status).toBe(200);
    const responseBody: unknown = response.body;

    expect(isUploadSuccessBody(responseBody)).toBe(true);

    if (!isUploadSuccessBody(responseBody)) {
      throw new Error('Expected a successful upload response body.');
    }

    expect(responseBody.title).toBe('Custom Episode Title');
    expect(responseBody.description).toBe('Custom episode description.');
    expect(addEpisode).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Custom Episode Title',
        description: 'Custom episode description.',
      }),
    );
  });

  it('attempts cleanup when audio extraction fails', async () => {
    const storageService = createStorageService();
    const app = createAuthenticatedTestApp(storageService);
    const unlinkMock = vi.mocked(unlink);
    vi.mocked(extractAudio).mockRejectedValue(
      new AudioExtractionError('FFmpeg failed.', {
        code: 'FFMPEG_FAILED',
      }),
    );

    const response = await request(app)
      .post('/')
      .set('x-api-key', testApiKey)
      .attach('file', Buffer.from('fake mp4 bytes'), {
        filename: 'episode.mp4',
        contentType: 'video/mp4',
      });

    expect(response.status).toBe(422);
    expect(
      unlinkMock.mock.calls.some(([filePath]) => {
        return typeof filePath === 'string' && filePath.endsWith('.mp4');
      }),
    ).toBe(true);
    expect(
      unlinkMock.mock.calls.some(([filePath]) => {
        return typeof filePath === 'string' && filePath.endsWith('.mp3');
      }),
    ).toBe(true);
  });

  it('returns 401 when the API key header is missing', async () => {
    const storageService = createStorageService();
    const app = createAuthenticatedTestApp(storageService);

    const response = await request(app).post('/');

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Invalid or missing API key',
      },
    });
    expect(extractAudio).not.toHaveBeenCalled();
  });

  it('returns 401 when the API key header is wrong', async () => {
    const storageService = createStorageService();
    const app = createAuthenticatedTestApp(storageService);

    const response = await request(app).post('/').set('x-api-key', 'wrong-api-key');

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Invalid or missing API key',
      },
    });
    expect(extractAudio).not.toHaveBeenCalled();
  });

  it('returns 500 when RSS generation fails', async () => {
    const storageService = createPassthroughStorageService();
    const addEpisode = vi.fn((): Promise<void> => {
      return Promise.reject(new Error('RSS generation failed.'));
    });
    const episodeRepository: EpisodeRepository = {
      addEpisode,
    };
    const app = createAuthenticatedTestApp(storageService, episodeRepository);
    mockSuccessfulExtraction();

    const response = await request(app)
      .post('/')
      .set('x-api-key', testApiKey)
      .attach('file', Buffer.from('fake mp4 bytes'), {
        filename: 'episode.mp4',
        contentType: 'video/mp4',
      });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      success: false,
      error: {
        code: 'RSS_GENERATION_FAILED',
        message: 'Failed to generate RSS feed.',
      },
    });
  });
});
