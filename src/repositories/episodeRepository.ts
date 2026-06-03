import type { Episode } from '../services/rssGenerator';

export type { Episode };

export interface EpisodeRepository {
  addEpisode(episode: Episode): Promise<void>;
}
