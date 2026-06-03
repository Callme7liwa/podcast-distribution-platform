import { describe, expect, it } from 'vitest';

import {
  appendEpisodeToRSSFeed,
  renderRSSFeed,
  type Episode,
  type PodcastChannelConfig,
} from '../rssGenerator';

const channelConfig: PodcastChannelConfig = {
  title: 'Test Podcast',
  description: 'A podcast used for unit tests.',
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

describe('renderRSSFeed', () => {
  it('creates a valid RSS XML string', () => {
    const feedXml = renderRSSFeed(
      [createEpisode('Episode One', 'https://example.com/audio/one.mp3')],
      channelConfig,
    );

    expect(feedXml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(feedXml).toContain(
      '<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">',
    );
    expect(feedXml).toContain('<channel>');
    expect(feedXml).toContain('<title>Test Podcast</title>');
    expect(feedXml).toContain('<itunes:explicit>false</itunes:explicit>');
    expect(feedXml).toContain('<itunes:category text="Technology"/>');
    expect(feedXml).toContain('<copyright>Test Author</copyright>');
    expect(feedXml).toContain('<item>');
    expect(feedXml).toContain('<title>Episode One</title>');
    expect(feedXml).toContain('</channel>');
    expect(feedXml).toContain('</rss>');
  });

  it('renders multiple items without duplicating the channel', () => {
    const feedXml = renderRSSFeed(
      [
        createEpisode('Episode One', 'https://example.com/audio/one.mp3'),
        createEpisode('Episode Two', 'https://example.com/audio/two.mp3'),
      ],
      channelConfig,
    );

    expect(countMatches(feedXml, /<channel>/g)).toBe(1);
    expect(countMatches(feedXml, /<\/channel>/g)).toBe(1);
    expect(countMatches(feedXml, /<item>/g)).toBe(2);
    expect(feedXml).toContain('<title>Episode One</title>');
    expect(feedXml).toContain('<title>Episode Two</title>');
  });

  it('renders an enclosure with url, length, and type="audio/mpeg"', () => {
    const feedXml = renderRSSFeed(
      [createEpisode('Episode One', 'https://example.com/audio/one.mp3')],
      channelConfig,
    );

    expect(feedXml).toContain(
      '<enclosure url="https://example.com/audio/one.mp3" length="123456" type="audio/mpeg"/>',
    );
  });

  it('renders a string with a parseable XML shape', () => {
    const feedXml = renderRSSFeed(
      [createEpisode('Episode One', 'https://example.com/audio/one.mp3')],
      channelConfig,
    );
    const trimmedFeedXml = feedXml.trim();

    expect(trimmedFeedXml.startsWith('<?xml') || trimmedFeedXml.startsWith('<rss')).toBe(true);
    expect(trimmedFeedXml.endsWith('</rss>')).toBe(true);
  });

  it('renders itunes:duration from the episode durationSeconds', () => {
    const feedXml = renderRSSFeed(
      [createEpisode('Episode One', 'https://example.com/audio/one.mp3')],
      channelConfig,
    );

    expect(feedXml).toContain('<itunes:duration>00:01:05</itunes:duration>');
  });

  it('renders a pubDate that can be parsed as a valid RFC 2822 date', () => {
    const feedXml = renderRSSFeed(
      [createEpisode('Episode One', 'https://example.com/audio/one.mp3')],
      channelConfig,
    );
    const pubDateMatch = feedXml.match(/<pubDate>([^<]+)<\/pubDate>/);

    if (pubDateMatch === null) {
      throw new Error('Expected feed.xml to contain a pubDate element.');
    }

    const pubDate = pubDateMatch[1];

    expect(new Date(pubDate).toString()).not.toBe('Invalid Date');
  });

  it('renders item-level Apple Podcasts fields', () => {
    const feedXml = renderRSSFeed(
      [createEpisode('Episode One', 'https://example.com/audio/one.mp3')],
      channelConfig,
    );

    expect(feedXml).toContain('<link>https://example.com/audio/one.mp3</link>');
    expect(countMatches(feedXml, /<itunes:explicit>false<\/itunes:explicit>/g)).toBe(2);
  });
});

describe('appendEpisodeToRSSFeed', () => {
  it('appends an item to an existing feed', () => {
    const initialFeed = renderRSSFeed(
      [createEpisode('Episode One', 'https://example.com/audio/one.mp3')],
      channelConfig,
    );
    const updatedFeed = appendEpisodeToRSSFeed(
      initialFeed,
      createEpisode('Episode Two', 'https://example.com/audio/two.mp3'),
    );

    expect(countMatches(updatedFeed, /<item>/g)).toBe(2);
    expect(updatedFeed).toContain('<title>Episode One</title>');
    expect(updatedFeed).toContain('<title>Episode Two</title>');
  });
});
