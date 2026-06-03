export interface PodcastChannelConfig {
  title: string;
  description: string;
  link: string;
  language: string;
  author: string;
  imageUrl: string;
  category: string;
  copyright: string;
}

export interface Episode {
  title: string;
  audioUrl: string;
  audioSizeBytes: number;
  durationSeconds: number;
  pubDate: Date;
  description: string;
}

const escapeXml = (value: string): string => {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
};

const formatDuration = (durationSeconds: number): string => {
  const normalizedDuration = Math.max(0, Math.floor(durationSeconds));
  const hours = Math.floor(normalizedDuration / 3600);
  const minutes = Math.floor((normalizedDuration % 3600) / 60);
  const seconds = normalizedDuration % 60;

  return [hours, minutes, seconds].map((unit) => unit.toString().padStart(2, '0')).join(':');
};

export const renderEpisodeItem = (episode: Episode): string => {
  const title = escapeXml(episode.title);
  const description = escapeXml(episode.description);
  const audioUrl = escapeXml(episode.audioUrl);
  const pubDate = escapeXml(episode.pubDate.toUTCString());
  const duration = escapeXml(formatDuration(episode.durationSeconds));
  const audioSizeBytes = Math.max(0, Math.floor(episode.audioSizeBytes)).toString();

  return [
    '    <item>',
    `      <title>${title}</title>`,
    `      <description>${description}</description>`,
    `      <pubDate>${pubDate}</pubDate>`,
    `      <guid isPermaLink="false">${audioUrl}</guid>`,
    `      <link>${audioUrl}</link>`,
    `      <enclosure url="${audioUrl}" length="${audioSizeBytes}" type="audio/mpeg"/>`,
    `      <itunes:duration>${duration}</itunes:duration>`,
    '      <itunes:explicit>false</itunes:explicit>',
    '    </item>',
  ].join('\n');
};

export const renderRSSFeed = (
  episodes: readonly Episode[],
  channelConfig: PodcastChannelConfig,
): string => {
  const items = episodes.map(renderEpisodeItem);

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">',
    '  <channel>',
    `    <title>${escapeXml(channelConfig.title)}</title>`,
    `    <description>${escapeXml(channelConfig.description)}</description>`,
    `    <link>${escapeXml(channelConfig.link)}</link>`,
    `    <language>${escapeXml(channelConfig.language)}</language>`,
    `    <itunes:author>${escapeXml(channelConfig.author)}</itunes:author>`,
    `    <itunes:image href="${escapeXml(channelConfig.imageUrl)}"/>`,
    '    <itunes:explicit>false</itunes:explicit>',
    `    <itunes:category text="${escapeXml(channelConfig.category)}"/>`,
    `    <copyright>${escapeXml(channelConfig.copyright)}</copyright>`,
    ...items,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');
};

export const appendEpisodeToRSSFeed = (feedXml: string, episode: Episode): string => {
  const channelCloseTag = '</channel>';
  const closeTagIndex = feedXml.lastIndexOf(channelCloseTag);

  if (closeTagIndex === -1) {
    throw new Error('Existing RSS feed is missing a closing </channel> tag.');
  }

  const item = `${renderEpisodeItem(episode)}\n`;

  return `${feedXml.slice(0, closeTagIndex)}${item}${feedXml.slice(closeTagIndex)}`;
};
