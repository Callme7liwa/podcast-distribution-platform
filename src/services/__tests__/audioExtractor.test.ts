import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from '../../logger';
import { AudioExtractionError, extractAudio, getAudioDuration } from '../audioExtractor';

let tempDirectory: string;

beforeEach(async () => {
  tempDirectory = await mkdtemp(path.join(os.tmpdir(), 'audio-extractor-'));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(tempDirectory, { force: true, recursive: true });
});

describe('getAudioDuration', () => {
  it('returns 0 and logs a warning when given a non-existent file', async () => {
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const missingFilePath = path.join(tempDirectory, `${randomUUID()}.mp3`);

    await expect(getAudioDuration(missingFilePath)).resolves.toBe(0);
    expect(warnSpy).toHaveBeenCalled();
  });

  it('returns a number that is not NaN for an empty file', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const emptyFilePath = path.join(tempDirectory, 'empty.mp3');
    await writeFile(emptyFilePath, '');

    const duration = await getAudioDuration(emptyFilePath);

    expect(typeof duration).toBe('number');
    expect(Number.isNaN(duration)).toBe(false);
  });

  it('always returns an integer duration', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const emptyFilePath = path.join(tempDirectory, 'empty-duration.mp3');
    await writeFile(emptyFilePath, '');

    const duration = await getAudioDuration(emptyFilePath);

    expect(Number.isInteger(duration)).toBe(true);
  });
});

describe('extractAudio', () => {
  it('rejects with AudioExtractionError when the input file does not exist', async () => {
    const missingInputPath = path.join(tempDirectory, `${randomUUID()}.mp4`);
    const outputPath = path.join(tempDirectory, 'output.mp3');

    await expect(
      extractAudio({
        inputPath: missingInputPath,
        outputPath,
      }),
    ).rejects.toBeInstanceOf(AudioExtractionError);
  });
});
