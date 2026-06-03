import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { LocalEpisodeRepository } from '../localEpisodeRepository';
import type { Episode } from '../episodeRepository';
import type { PodcastChannelConfig } from '../../services/rssGenerator';

const channelConfig: PodcastChannelConfig = {
  title: 'Test Podcast',
  description: 'A podcast used for repository tests.',
  link: 'https://example.com',
  language: 'en-us',
  author: 'Test Author',
  imageUrl: 'https://example.com/image.png',
  category: 'Technology',
  copyright: 'Test Author',
};

const createEpisode = (title: string, audioUrl: string): Episode => {
  return {
    title,
    audioUrl,
    audioSizeBytes: 123456,
    durationSeconds: 65,
    pubDate: new Date('2026-06-03T08:00:00.000Z'),
    description: `${title} description`,
  };
};

const countMatches = (value: string, pattern: RegExp): number => {
  return value.match(pattern)?.length ?? 0;
};

let tempDirectory: string;
let feedPath: string;
let repository: LocalEpisodeRepository;

beforeEach(async () => {
  tempDirectory = await mkdtemp(path.join(os.tmpdir(), 'episode-repository-'));
  feedPath = path.join(tempDirectory, 'public', 'feed.xml');
  repository = new LocalEpisodeRepository(channelConfig, feedPath);
});

afterEach(async () => {
  await rm(tempDirectory, { force: true, recursive: true });
});

describe('LocalEpisodeRepository', () => {
  it('creates feed.xml when adding the first episode', async () => {
    await repository.addEpisode(createEpisode('Episode One', 'https://example.com/audio/one.mp3'));

    const feedXml = await readFile(feedPath, 'utf8');

    expect(feedXml).toContain('<title>Test Podcast</title>');
    expect(feedXml).toContain('<title>Episode One</title>');
  });

  it('appends new episodes without duplicating the channel', async () => {
    await repository.addEpisode(createEpisode('Episode One', 'https://example.com/audio/one.mp3'));
    await repository.addEpisode(createEpisode('Episode Two', 'https://example.com/audio/two.mp3'));

    const feedXml = await readFile(feedPath, 'utf8');

    expect(countMatches(feedXml, /<channel>/g)).toBe(1);
    expect(countMatches(feedXml, /<\/channel>/g)).toBe(1);
    expect(countMatches(feedXml, /<item>/g)).toBe(2);
    expect(feedXml).toContain('<title>Episode One</title>');
    expect(feedXml).toContain('<title>Episode Two</title>');
  });
});
