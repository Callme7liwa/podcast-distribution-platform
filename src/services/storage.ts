import { copyFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

export interface StorageService {
  saveFile(localPath: string, destPath: string): Promise<string>;
}

export class LocalStorageService implements StorageService {
  async saveFile(localPath: string, destPath: string): Promise<string> {
    await mkdir(path.dirname(destPath), { recursive: true });
    await copyFile(localPath, destPath);

    return destPath;
  }
}
