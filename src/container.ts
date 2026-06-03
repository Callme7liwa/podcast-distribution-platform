import { config } from './config';
import { LocalEpisodeRepository } from './repositories/localEpisodeRepository';
import type { EpisodeRepository } from './repositories/episodeRepository';
import { LocalStorageService, type StorageService } from './services/storage';

export const storageService: StorageService = new LocalStorageService();
export const episodeRepository: EpisodeRepository = new LocalEpisodeRepository(config.podcast);
