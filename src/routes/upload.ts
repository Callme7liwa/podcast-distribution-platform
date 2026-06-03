import { mkdir, stat, unlink } from 'node:fs/promises';
import path from 'node:path';

import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';

import { config } from '../config';
import { logger } from '../logger';
import { AudioExtractionError, extractAudio, getAudioDuration } from '../services/audioExtractor';
import type { EpisodeRepository } from '../repositories/episodeRepository';
import type { StorageService } from '../services/storage';

type UploadErrorCode =
  | 'INVALID_FILE_TYPE'
  | 'FILE_TOO_LARGE'
  | 'MISSING_FILE'
  | 'UPLOAD_FAILED'
  | 'AUDIO_EXTRACTION_FAILED'
  | 'STORAGE_SAVE_FAILED'
  | 'RSS_GENERATION_FAILED';

interface UploadRouteErrorDetails {
  code: UploadErrorCode;
  cause?: unknown;
}

const uploadErrorStatusCodes: Record<UploadErrorCode, number> = {
  INVALID_FILE_TYPE: 415,
  FILE_TOO_LARGE: 413,
  MISSING_FILE: 400,
  UPLOAD_FAILED: 500,
  AUDIO_EXTRACTION_FAILED: 422,
  STORAGE_SAVE_FAILED: 500,
  RSS_GENERATION_FAILED: 500,
};

interface UploadSuccessResponse {
  success: true;
  title: string;
  description: string;
  audioUrl: string;
  feedUrl: string;
  processingTimeMs: number;
}

interface UploadRequestBody {
  title?: unknown;
  description?: unknown;
}

interface UploadErrorResponse {
  success: false;
  error: {
    code: UploadErrorCode;
    message: string;
  };
}

class UploadRouteError extends Error {
  readonly code: UploadErrorCode;
  readonly statusCode: number;
  readonly cause?: unknown;

  constructor(message: string, details: UploadRouteErrorDetails) {
    super(message);
    this.name = 'UploadRouteError';
    this.code = details.code;
    this.statusCode = uploadErrorStatusCodes[details.code];
    this.cause = details.cause;
  }
}

const uploadsDirectory = path.join(process.cwd(), 'uploads');
const audioDirectory = path.join(process.cwd(), 'public', 'audio');
const maxUploadSizeBytes = 500 * 1024 * 1024;

const sanitizeFileBaseName = (filename: string): string => {
  const baseName = path.parse(filename).name;
  const sanitizedBaseName = baseName
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();

  return sanitizedBaseName.length > 0 ? sanitizedBaseName : 'episode';
};

const hasErrorCode = (error: unknown, code: string): boolean => {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
};

const resolveOptionalTextField = (value: unknown, fallback: string): string => {
  if (typeof value !== 'string') {
    return fallback;
  }

  const trimmedValue = value.trim();

  return trimmedValue.length > 0 ? trimmedValue : fallback;
};

const deleteTemporaryFile = async (
  requestId: string,
  filePath: string | undefined,
  label: string,
): Promise<void> => {
  if (filePath === undefined) {
    return;
  }

  try {
    await unlink(filePath);
  } catch (error: unknown) {
    if (hasErrorCode(error, 'ENOENT')) {
      return;
    }

    logger.warn(
      {
        requestId,
        filePath,
        err: error,
      },
      `Failed to delete ${label}`,
    );
  }
};

const toUploadRouteError = (error: unknown): UploadRouteError => {
  if (error instanceof UploadRouteError) {
    return error;
  }

  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return new UploadRouteError('Uploaded file exceeds the 500MB limit.', {
        code: 'FILE_TOO_LARGE',
        cause: error,
      });
    }

    return new UploadRouteError(error.message, {
      code: 'UPLOAD_FAILED',
      cause: error,
    });
  }

  if (error instanceof AudioExtractionError) {
    return new UploadRouteError(error.message, {
      code: 'AUDIO_EXTRACTION_FAILED',
      cause: error,
    });
  }

  const message = error instanceof Error ? error.message : 'Upload failed.';

  return new UploadRouteError(message, {
    code: 'UPLOAD_FAILED',
    cause: error,
  });
};

const multerOptions: multer.Options = {
  storage: multer.diskStorage({
    destination: (_request, _file, callback): void => {
      mkdir(uploadsDirectory, { recursive: true })
        .then(() => {
          callback(null, uploadsDirectory);
        })
        .catch((error: unknown) => {
          callback(toUploadRouteError(error), uploadsDirectory);
        });
    },
    filename: (_request, file, callback): void => {
      const timestamp = Date.now();
      const safeBaseName = sanitizeFileBaseName(file.originalname);

      callback(null, `${timestamp.toString()}-${safeBaseName}.mp4`);
    },
  }),
  fileFilter: (_request, file, callback): void => {
    const hasMp4Extension = path.extname(file.originalname).toLowerCase() === '.mp4';
    const hasMp4MimeType = file.mimetype === 'video/mp4';

    if (!hasMp4Extension || !hasMp4MimeType) {
      callback(
        new UploadRouteError('Only MP4 uploads are supported.', {
          code: 'INVALID_FILE_TYPE',
        }),
      );
      return;
    }

    callback(null, true);
  },
  limits: {
    fileSize: maxUploadSizeBytes,
    fields: 3,
    files: 1,
    parts: 4,
    headerPairs: 20,
  },
};

const upload = multer(multerOptions);

export const createUploadRouter = (
  storageService: StorageService,
  episodeRepository: EpisodeRepository,
): Router => {
  const uploadRouter: Router = Router();

  uploadRouter.post(
    '/',
    upload.single('file'),
    async (
      request: Request<Record<string, never>, UploadSuccessResponse, UploadRequestBody>,
      response: Response<UploadSuccessResponse>,
      next: NextFunction,
    ): Promise<void> => {
      const startTime = Date.now();
      const requestId = request.requestId;
      let uploadedFile: Express.Multer.File | undefined;
      let temporaryAudioPath: string | undefined;

      try {
        uploadedFile = request.file;

        if (uploadedFile === undefined) {
          throw new UploadRouteError('No MP4 file was uploaded.', {
            code: 'MISSING_FILE',
          });
        }

        logger.info(
          {
            requestId,
            originalName: uploadedFile.originalname,
            storedName: uploadedFile.filename,
            sizeBytes: uploadedFile.size,
            mimeType: uploadedFile.mimetype,
          },
          'Upload file received',
        );

        const defaultEpisodeTitle = path.parse(uploadedFile.originalname).name;
        const defaultEpisodeDescription = `Episode generated from ${uploadedFile.originalname}.`;
        const episodeTitle = resolveOptionalTextField(request.body.title, defaultEpisodeTitle);
        const episodeDescription = resolveOptionalTextField(
          request.body.description,
          defaultEpisodeDescription,
        );
        const audioFileName = `${path.parse(uploadedFile.filename).name}.mp3`;
        temporaryAudioPath = path.join(uploadsDirectory, audioFileName);
        const audioPath = path.join(audioDirectory, audioFileName);
        const audioUrl = `${config.baseUrl}/audio/${encodeURIComponent(audioFileName)}`;
        const feedUrl = `${config.baseUrl}/feed.xml`;

        logger.info(
          {
            requestId,
            inputPath: uploadedFile.path,
            outputPath: temporaryAudioPath,
          },
          'Audio extraction started',
        );

        const extractedAudioPath = await extractAudio({
          inputPath: uploadedFile.path,
          outputPath: temporaryAudioPath,
        });

        logger.info(
          {
            requestId,
            outputPath: extractedAudioPath,
          },
          'Audio extraction completed',
        );

        let savedAudioPath: string;

        try {
          savedAudioPath = await storageService.saveFile(extractedAudioPath, audioPath);
        } catch (error: unknown) {
          throw new UploadRouteError('Failed to save extracted audio.', {
            code: 'STORAGE_SAVE_FAILED',
            cause: error,
          });
        }

        const audioStats = await stat(savedAudioPath);
        const durationSeconds = await getAudioDuration(savedAudioPath);

        logger.info(
          {
            requestId,
            audioUrl,
            feedUrl,
            durationSeconds,
          },
          'RSS generation started',
        );

        try {
          await episodeRepository.addEpisode({
            title: episodeTitle,
            audioUrl,
            audioSizeBytes: audioStats.size,
            durationSeconds,
            pubDate: new Date(),
            description: episodeDescription,
          });
        } catch (error: unknown) {
          throw new UploadRouteError('Failed to generate RSS feed.', {
            code: 'RSS_GENERATION_FAILED',
            cause: error,
          });
        }

        logger.info(
          {
            requestId,
            feedUrl,
          },
          'RSS generation completed',
        );

        const processingTimeMs = Date.now() - startTime;

        response.status(200).json({
          success: true,
          title: episodeTitle,
          description: episodeDescription,
          audioUrl,
          feedUrl,
          processingTimeMs,
        });
      } catch (error: unknown) {
        next(toUploadRouteError(error));
      } finally {
        await deleteTemporaryFile(requestId, uploadedFile?.path, 'temporary uploaded MP4');
        await deleteTemporaryFile(requestId, temporaryAudioPath, 'temporary extracted MP3');
      }
    },
  );

  uploadRouter.use(
    (
      error: unknown,
      request: Request,
      response: Response<UploadErrorResponse>,
      _next: NextFunction,
    ): void => {
      const uploadError = toUploadRouteError(error);

      logger.error(
        {
          requestId: request.requestId,
          code: uploadError.code,
          err: uploadError,
        },
        'Upload failed',
      );

      response.status(uploadError.statusCode).json({
        success: false,
        error: {
          code: uploadError.code,
          message: uploadError.message,
        },
      });
    },
  );

  return uploadRouter;
};
