import fs from 'fs';
import path from 'path';

interface EpisodeEntry {
  imdbId?: string;
  tmdbId?: number;
}

interface CacheEntry {
  imdbId?: string;
  tmdbId?: number;
  episodes?: Record<string, EpisodeEntry>;
}

export class IdResolver {
  private tmdbToken: string | null;
  private cachePath: string;
  private cache: Record<number, CacheEntry> = {};

  constructor(workspaceDir: string) {
    this.cachePath = path.join(workspaceDir, 'id-cache.json');
    this.tmdbToken = process.env.IMDB_API_KEY || null;

    if (fs.existsSync(this.cachePath)) {
      try {
        this.cache = JSON.parse(fs.readFileSync(this.cachePath, 'utf8'));
        console.log(`Loaded ${Object.keys(this.cache).length} cached items from id-cache.json`);
      } catch (err) {
        console.error('Failed to parse id-cache.json, starting with empty cache:', err);
      }
    }
  }

  private saveCache() {
    try {
      fs.writeFileSync(this.cachePath, JSON.stringify(this.cache, null, 2), 'utf8');
    } catch (err) {
      console.error('Failed to save id-cache.json:', err);
    }
  }

  private async fetchTMDB(endpoint: string): Promise<any> {
    if (!this.tmdbToken) return null;
    const url = `https://api.themoviedb.org/3${endpoint}`;

    let attempt = 0;
    let delay = 50; // start at 50ms

    while (attempt < 10) {
      try {
        const res = await fetch(url, {
          headers: {
            'Authorization': `Bearer ${this.tmdbToken}`,
            'Accept': 'application/json'
          }
        });

        if (res.ok) {
          return await res.json();
        }

        if (res.status === 429 || res.status >= 500) {
          attempt++;
          console.warn(`  TMDB API status ${res.status} on ${endpoint}. Retrying in ${delay}ms... (attempt ${attempt})`);
          await new Promise(resolve => setTimeout(resolve, delay));
          delay = Math.min(delay * 2, 30000); // Exponential backoff up to 30s max
          continue;
        }

        if (res.status === 404) {
          return null; // Not found, don't retry
        }

        throw new Error(`TMDB API request failed with status ${res.status} on ${endpoint}`);
      } catch (err) {
        attempt++;
        console.error(`  TMDB fetch exception on ${endpoint} (attempt ${attempt}):`, err);
        await new Promise(resolve => setTimeout(resolve, delay));
        delay = Math.min(delay * 2, 30000);
      }
    }

    throw new Error(`TMDB API request failed after ${attempt} attempts on ${endpoint}`);
  }

  /**
   * Resolves the IMDb ID (and optional TMDB ID) for an Allocine item.
   */
  public async resolve(
    allocineId: number,
    title: string,
    year: number | undefined,
    isShow: boolean,
    preExistingImdb: string | undefined
  ): Promise<CacheEntry> {
    // 1. Get or initialize cache entry
    if (!this.cache[allocineId]) {
      this.cache[allocineId] = {};
    }
    const entry = this.cache[allocineId];

    // Populate preExistingImdb if available and missing
    if (preExistingImdb && preExistingImdb.startsWith('tt') && !entry.imdbId) {
      entry.imdbId = preExistingImdb;
      this.saveCache();
    }

    // 2. If tmdbId is already resolved, return cache
    if (entry.tmdbId) {
      return entry;
    }

    // 3. Otherwise, resolve tmdbId
    if (!this.tmdbToken) {
      console.warn(`  No TMDB token configured. Cannot resolve ID for "${title}" (${allocineId})`);
      return entry;
    }

    let tmdbId: number | undefined;

    // Approach 3a: If we have an IMDb ID, use TMDB /find endpoint (most accurate)
    if (entry.imdbId) {
      console.log(`Resolving TMDB ID via IMDb ID "${entry.imdbId}" for "${title}"...`);
      const findRes = await this.fetchTMDB(`/find/${entry.imdbId}?external_source=imdb_id`);
      const result = isShow ? findRes?.tv_results?.[0] : findRes?.movie_results?.[0];
      if (result) {
        tmdbId = result.id;
      }
    }

    // Approach 3b: Search TMDB with title & year
    if (!tmdbId && year) {
      console.log(`Searching TMDB for "${title}" (${year})...`);
      const searchEndpoint = isShow
        ? `/search/tv?query=${encodeURIComponent(title)}&first_air_date_year=${year}`
        : `/search/movie?query=${encodeURIComponent(title)}&year=${year}`;
      const searchRes = await this.fetchTMDB(searchEndpoint);
      if (searchRes?.results?.length > 0) {
        tmdbId = searchRes.results[0].id;
      }
    }

    // Approach 3c: Search TMDB with title only
    if (!tmdbId) {
      console.log(`Searching TMDB for "${title}" (no year)...`);
      const searchEndpoint = isShow
        ? `/search/tv?query=${encodeURIComponent(title)}`
        : `/search/movie?query=${encodeURIComponent(title)}`;
      const searchRes = await this.fetchTMDB(searchEndpoint);
      if (searchRes?.results?.length > 0) {
        tmdbId = searchRes.results[0].id;
      }
    }

    // Approach 3d: Search TMDB by simplified title (split by colon)
    if (!tmdbId && title.includes(':')) {
      const simplifiedTitle = title.split(':')[0].trim();
      console.log(`Searching TMDB for simplified title: "${simplifiedTitle}"...`);
      if (year) {
        const searchEndpoint = isShow
          ? `/search/tv?query=${encodeURIComponent(simplifiedTitle)}&first_air_date_year=${year}`
          : `/search/movie?query=${encodeURIComponent(simplifiedTitle)}&year=${year}`;
        const searchRes = await this.fetchTMDB(searchEndpoint);
        if (searchRes?.results?.length > 0) {
          tmdbId = searchRes.results[0].id;
        }
      }
      if (!tmdbId) {
        const searchEndpoint = isShow
          ? `/search/tv?query=${encodeURIComponent(simplifiedTitle)}`
          : `/search/movie?query=${encodeURIComponent(simplifiedTitle)}`;
        const searchRes = await this.fetchTMDB(searchEndpoint);
        if (searchRes?.results?.length > 0) {
          tmdbId = searchRes.results[0].id;
        }
      }
    }

    if (!tmdbId) {
      console.warn(`  Could not find "${title}" on TMDB.`);
      return entry;
    }

    // If we resolved tmdbId, retrieve missing IMDb ID if needed
    let imdbId: string | undefined = entry.imdbId;

    if (!imdbId) {
      if (isShow) {
        const idsRes = await this.fetchTMDB(`/tv/${tmdbId}/external_ids`);
        imdbId = idsRes?.imdb_id || undefined;
      } else {
        const detailRes = await this.fetchTMDB(`/movie/${tmdbId}`);
        imdbId = detailRes?.imdb_id || undefined;
      }
    }

    console.log(`  Resolved "${title}" to IMDb: ${imdbId || 'N/A'}, TMDB: ${tmdbId}`);
    entry.tmdbId = tmdbId;
    if (imdbId) {
      entry.imdbId = imdbId;
    }
    this.saveCache();
    return entry;
  }

  /**
   * Resolves the IMDb ID and TMDB ID of a specific episode for a show.
   */
  public async resolveEpisodeIds(
    showAllocineId: number,
    showTmdbId: number,
    seasonNumber: number,
    episodeNumber: number
  ): Promise<EpisodeEntry | null> {
    const entry = this.cache[showAllocineId];
    if (!entry) return null;

    if (!entry.episodes) {
      entry.episodes = {};
    }

    const key = `${seasonNumber}_${episodeNumber}`;
    if (entry.episodes[key]) {
      return entry.episodes[key];
    }

    if (!this.tmdbToken) return null;

    // 1. Fetch TMDB season details first to get the episode's TMDB ID
    console.log(`  Resolving TMDB ID for Season ${seasonNumber} of TMDB Show ${showTmdbId}...`);
    const seasonRes = await this.fetchTMDB(`/tv/${showTmdbId}/season/${seasonNumber}`);
    if (seasonRes?.episodes) {
      // Find the specific episode in the list
      const targetEp = seasonRes.episodes.find((e: any) => e.episode_number === episodeNumber);
      if (targetEp && targetEp.id) {
        // 2. Fetch the external IDs of this episode to get its IMDb ID
        console.log(`  Resolving IMDb ID for Season ${seasonNumber} Episode ${episodeNumber} (TMDB ID ${targetEp.id})...`);
        const extRes = await this.fetchTMDB(`/tv/${showTmdbId}/season/${seasonNumber}/episode/${episodeNumber}/external_ids`);
        const epEntry: EpisodeEntry = {
          tmdbId: targetEp.id,
          imdbId: extRes?.imdb_id || undefined
        };
        entry.episodes[key] = epEntry;
        this.saveCache();
        return epEntry;
      }
    }

    return null;
  }
}
