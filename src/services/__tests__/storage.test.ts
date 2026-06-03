import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { LocalStorageService } from '../storage';

let tempDirectory: string;
let storageService: LocalStorageService;

beforeEach(async () => {
  tempDirectory = await mkdtemp(path.join(os.tmpdir(), 'local-storage-'));
  storageService = new LocalStorageService();
});

afterEach(async () => {
  await rm(tempDirectory, { force: true, recursive: true });
});

describe('LocalStorageService', () => {
  it('copies a file to the destination path', async () => {
    const sourcePath = path.join(tempDirectory, 'source.txt');
    const destinationPath = path.join(tempDirectory, 'output', 'copied.txt');
    await writeFile(sourcePath, 'podcast audio bytes');

    await storageService.saveFile(sourcePath, destinationPath);

    await expect(readFile(destinationPath, 'utf8')).resolves.toBe('podcast audio bytes');
  });

  it('creates the destination directory if it does not exist', async () => {
    const sourcePath = path.join(tempDirectory, 'source.txt');
    const destinationPath = path.join(tempDirectory, 'nested', 'destination', 'copied.txt');
    await writeFile(sourcePath, 'podcast audio bytes');

    await storageService.saveFile(sourcePath, destinationPath);

    const destinationDirectoryStats = await stat(path.dirname(destinationPath));

    expect(destinationDirectoryStats.isDirectory()).toBe(true);
  });

  it('returns the destination path', async () => {
    const sourcePath = path.join(tempDirectory, 'source.txt');
    const destinationPath = path.join(tempDirectory, 'output', 'copied.txt');
    await writeFile(sourcePath, 'podcast audio bytes');

    await expect(storageService.saveFile(sourcePath, destinationPath)).resolves.toBe(
      destinationPath,
    );
  });
});
