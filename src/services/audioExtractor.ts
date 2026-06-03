import { spawn } from 'node:child_process';

import { logger } from '../logger';

export interface AudioExtractionOptions {
  inputPath: string;
  outputPath: string;
}

export type AudioExtractionErrorCode = 'FFMPEG_NOT_FOUND' | 'FFMPEG_FAILED' | 'FFMPEG_TERMINATED';

export interface AudioExtractionErrorDetails {
  code: AudioExtractionErrorCode;
  exitCode?: number;
  signal?: NodeJS.Signals;
  stderr?: string;
}

export class AudioExtractionError extends Error {
  readonly code: AudioExtractionErrorCode;
  readonly exitCode?: number;
  readonly signal?: NodeJS.Signals;
  readonly stderr?: string;

  constructor(message: string, details: AudioExtractionErrorDetails) {
    super(message);
    this.name = 'AudioExtractionError';
    this.code = details.code;
    this.exitCode = details.exitCode;
    this.signal = details.signal;
    this.stderr = details.stderr;
  }
}

const progressPatterns = [/time=(?<time>\S+)/, /Duration: (?<duration>\S+)/];
const ffmpegExtractionTimeoutMs = 300_000;
const ffprobeDurationTimeoutMs = 30_000;

const extractProgressMessages = (chunk: string): string[] => {
  return progressPatterns.flatMap((pattern) => {
    const match = pattern.exec(chunk);
    const value = match?.groups?.time ?? match?.groups?.duration;

    return value === undefined ? [] : [value.replace(',', '')];
  });
};

export const extractAudio = (options: AudioExtractionOptions): Promise<string> => {
  const { inputPath, outputPath } = options;
  const ffmpegArgs = [
    '-y',
    '-i',
    inputPath,
    '-vn',
    '-map',
    'a:0',
    '-codec:a',
    'libmp3lame',
    '-f',
    'mp3',
    outputPath,
  ];

  logger.info(
    {
      inputPath,
      outputPath,
    },
    'Starting audio extraction',
  );

  return new Promise<string>((resolve, reject) => {
    let stderr = '';
    let isSettled = false;
    const abortController = new AbortController();

    const ffmpeg = spawn('ffmpeg', ffmpegArgs, {
      signal: abortController.signal,
      stdio: ['ignore', 'ignore', 'pipe'],
    });

    const timeout = setTimeout(() => {
      logger.warn(
        {
          inputPath,
          outputPath,
          timeoutMs: ffmpegExtractionTimeoutMs,
        },
        'FFmpeg process timed out',
      );
      rejectOnce(
        new AudioExtractionError('FFmpeg process timed out after 5 minutes', {
          code: 'FFMPEG_TERMINATED',
          stderr,
        }),
      );
      abortController.abort();
      ffmpeg.kill('SIGTERM');
    }, ffmpegExtractionTimeoutMs);
    timeout.unref();

    const rejectOnce = (error: AudioExtractionError): void => {
      if (isSettled) {
        return;
      }

      isSettled = true;
      clearTimeout(timeout);
      reject(error);
    };

    const resolveOnce = (): void => {
      if (isSettled) {
        return;
      }

      isSettled = true;
      clearTimeout(timeout);
      logger.info(
        {
          outputPath,
        },
        'Completed audio extraction',
      );
      resolve(outputPath);
    };

    ffmpeg.stderr.setEncoding('utf8');
    ffmpeg.stderr.on('data', (chunk: string) => {
      stderr += chunk;

      for (const progressMessage of extractProgressMessages(chunk)) {
        logger.info(
          {
            progress: progressMessage,
          },
          'Audio extraction progress',
        );
      }
    });

    ffmpeg.on('error', (error: NodeJS.ErrnoException) => {
      const errorCode: AudioExtractionErrorCode =
        error.code === 'ENOENT' ? 'FFMPEG_NOT_FOUND' : 'FFMPEG_FAILED';

      rejectOnce(
        new AudioExtractionError(error.message, {
          code: errorCode,
          stderr,
        }),
      );
    });

    ffmpeg.on('close', (exitCode: number | null, signal: NodeJS.Signals | null) => {
      if (exitCode === 0) {
        resolveOnce();
        return;
      }

      if (signal !== null) {
        rejectOnce(
          new AudioExtractionError(`FFmpeg process terminated with signal ${signal}.`, {
            code: 'FFMPEG_TERMINATED',
            signal,
            stderr,
          }),
        );
        return;
      }

      const exitCodeText = exitCode === null ? 'unknown' : exitCode.toString();

      rejectOnce(
        new AudioExtractionError(`FFmpeg exited with code ${exitCodeText}.`, {
          code: 'FFMPEG_FAILED',
          exitCode: exitCode ?? undefined,
          stderr,
        }),
      );
    });
  });
};

export const getAudioDuration = (filePath: string): Promise<number> => {
  const ffprobeArgs = [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=noprint_wrappers=1:nokey=1',
    filePath,
  ];

  return new Promise<number>((resolve) => {
    let stdout = '';
    let stderr = '';
    let isSettled = false;
    const abortController = new AbortController();

    const ffprobe = spawn('ffprobe', ffprobeArgs, {
      signal: abortController.signal,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const timeout = setTimeout(() => {
      logger.warn(
        {
          filePath,
          timeoutMs: ffprobeDurationTimeoutMs,
        },
        'FFprobe process timed out',
      );
      resolveWithFallback('ffprobe_timeout');
      abortController.abort();
      ffprobe.kill('SIGTERM');
    }, ffprobeDurationTimeoutMs);
    timeout.unref();

    const resolveWithFallback = (reason: string): void => {
      if (isSettled) {
        return;
      }

      isSettled = true;
      clearTimeout(timeout);
      logger.warn(
        {
          filePath,
          stderr,
          reason,
        },
        'Unable to determine audio duration; defaulting to 0 seconds',
      );
      resolve(0);
    };

    const resolveOnce = (durationSeconds: number): void => {
      if (isSettled) {
        return;
      }

      isSettled = true;
      clearTimeout(timeout);
      resolve(durationSeconds);
    };

    ffprobe.stdout.setEncoding('utf8');
    ffprobe.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });

    ffprobe.stderr.setEncoding('utf8');
    ffprobe.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });

    ffprobe.on('error', (error: NodeJS.ErrnoException) => {
      stderr += error.message;
      resolveWithFallback(error.code ?? 'ffprobe_spawn_error');
    });

    ffprobe.on('close', (exitCode: number | null) => {
      if (exitCode !== 0) {
        const exitCodeText = exitCode === null ? 'unknown' : exitCode.toString();

        resolveWithFallback(`ffprobe_exit_${exitCodeText}`);
        return;
      }

      const parsedDuration = Number.parseFloat(stdout.trim());

      if (Number.isNaN(parsedDuration)) {
        resolveWithFallback('ffprobe_duration_nan');
        return;
      }

      resolveOnce(Math.round(parsedDuration));
    });
  });
};
