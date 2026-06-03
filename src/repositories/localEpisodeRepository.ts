import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { Episode, EpisodeRepository } from './episodeRepository';
import {
  appendEpisodeToRSSFeed,
  renderRSSFeed,
  type PodcastChannelConfig,
} from '../services/rssGenerator';

export class LocalEpisodeRepository implements EpisodeRepository {
  private feedWriteLock: Promise<void> = Promise.resolve();

  constructor(
    private readonly channelConfig: PodcastChannelConfig,
    private readonly feedPath = path.join(process.cwd(), 'public', 'feed.xml'),
  ) {}

  async addEpisode(episode: Episode): Promise<void> {
    await this.withFeedWriteLock(async () => {
      const existingFeed = await this.readExistingFeed();
      const updatedFeed =
        existingFeed === null
          ? renderRSSFeed([episode], this.channelConfig)
          : appendEpisodeToRSSFeed(existingFeed, episode);

      await mkdir(path.dirname(this.feedPath), { recursive: true });
      await writeFile(this.feedPath, updatedFeed, 'utf8');
    });
  }

  private async withFeedWriteLock<T>(operation: () => Promise<T>): Promise<T> {
    const queuedOperation = this.feedWriteLock.then(operation, operation);
    this.feedWriteLock = queuedOperation.then(
      () => undefined,
      () => undefined,
    );

    return queuedOperation;
  }

  private async readExistingFeed(): Promise<string | null> {
    try {
      return await readFile(this.feedPath, 'utf8');
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'ENOENT'
      ) {
        return null;
      }

      throw error;
    }
  }
}
