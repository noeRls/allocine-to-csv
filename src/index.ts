import path from 'path';
import dotenv from 'dotenv';
import { AllocineClient, AllocineMovie, AllocineSeries } from './allocine';
import { IdResolver } from './resolver';
import { CsvWriter, CsvRow } from './csv';

// Load .env configuration
dotenv.config();

async function main() {
  const workspaceDir = process.cwd();
  const cookiePath = path.join(workspaceDir, 'cookie.txt');
  const outputPath = path.join(workspaceDir, 'allocine_export.csv');

  console.log('==================================================');
  console.log('         ALLOCINE TO CSV EXPORT STARTING           ');
  console.log('==================================================');

  try {
    // 1. Initialize Clients
    const allocine = new AllocineClient(cookiePath);
    const resolver = new IdResolver(workspaceDir);

    // 2. Fetch Data from Allocine GraphQL
    const watchedMovies = await allocine.getMovies(['SEENIT', 'OPINION']);
    const watchlistMovies = await allocine.getMovies(['WANTTOSEE']);
    const watchedSeries = await allocine.getSeries(['SEEN', 'FOLLOWED', 'RATING_ON_SERIES_AND_SEASONS'], true);
    const watchlistSeries = await allocine.getSeries(['WANT_TO_SEE'], false);

    console.log('\nGraphQL Fetch Summary:');
    console.log(`- Watched Movies: ${watchedMovies.length}`);
    console.log(`- Watchlist Movies: ${watchlistMovies.length}`);
    console.log(`- Watched Series: ${watchedSeries.length}`);
    console.log(`- Watchlist Series: ${watchlistSeries.length}\n`);

    // 3. Resolve IDs
    console.log('Resolving IDs to IMDb/TMDB (using cache where available)...');

    // We will collect all rows to write
    const csvRows: CsvRow[] = [];

    // Helper to format ISO date safely
    const formatIsoDate = (dateStr?: string): string | undefined => {
      if (!dateStr) return undefined;
      // If it doesn't end with Z or timezone, append Z to match ISO 8601
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(dateStr)) {
        return dateStr + 'Z';
      }
      return dateStr;
    };

    // Helper to scale rating (Base 5 -> Base 10)
    const scaleRating = (rating?: number): number | undefined => {
      if (rating === undefined) return undefined;
      return Math.round(rating * 2);
    };

    // 3a. Process Watched Movies
    console.log('\nProcessing Watched Movies...');
    for (const m of watchedMovies) {
      const resolved = await resolver.resolve(m.internalId, m.title, m.year, false, m.imdb);
      csvRows.push({
        imdb_id: resolved.imdbId,
        tmdb_id: resolved.tmdbId,
        type: 'movie',
        watched_at: formatIsoDate(m.watchedAt) || 'unknown',
        rating: scaleRating(m.rating),
        rated_at: formatIsoDate(m.ratedAt),
        title: m.title
      });
    }

    // 3b. Process Watchlist Movies
    console.log('\nProcessing Watchlist Movies...');
    for (const m of watchlistMovies) {
      const resolved = await resolver.resolve(m.internalId, m.title, m.year, false, m.imdb);
      csvRows.push({
        imdb_id: resolved.imdbId,
        tmdb_id: resolved.tmdbId,
        type: 'movie',
        watchlisted_at: formatIsoDate(m.watchlistedAt) || 'unknown',
        title: m.title
      });
    }

    // 3c. Process Watched Series & Episodes
    console.log('\nProcessing Watched TV Shows (expanding to episode-level)...');
    for (const s of watchedSeries) {
      const resolved = await resolver.resolve(s.internalId, s.title, s.year, true, s.imdb);

      // Collect watched episodes first
      const episodeRowsForShow: CsvRow[] = [];
      if (s.seasons) {
        for (const season of s.seasons) {
          for (const ep of season.episodes) {
            if (ep.seen) {
              let epTmdbId: number | undefined;
              if (resolved.tmdbId) {
                const epResolvedId = await resolver.resolveEpisodeTmdbId(
                  s.internalId,
                  resolved.tmdbId,
                  season.number,
                  ep.number
                );
                if (epResolvedId) {
                  epTmdbId = epResolvedId;
                }
              }

              episodeRowsForShow.push({
                imdb_id: epTmdbId ? undefined : resolved.imdbId,
                tmdb_id: epTmdbId || resolved.tmdbId,
                type: 'episode',
                season: season.number,
                episode: ep.number,
                watched_at: formatIsoDate(s.watchedAt) || 'unknown',
                title: s.title
              });
            }
          }
        }
      }

      if (episodeRowsForShow.length > 0) {
        // If there are watched episodes, only output the episodes (NO show row)
        csvRows.push(...episodeRowsForShow);
        console.log(`  Show: "${s.title}" -> Added ${episodeRowsForShow.length} watched episodes (omitted show row).`);
      } else {
        // If there are no watched episodes, output a show row representing the watch event/rating
        csvRows.push({
          imdb_id: resolved.imdbId,
          tmdb_id: resolved.tmdbId,
          type: 'show',
          watched_at: formatIsoDate(s.watchedAt) || 'unknown',
          rating: scaleRating(s.rating),
          rated_at: formatIsoDate(s.ratedAt),
          title: s.title
        });
        console.log(`  Show: "${s.title}" -> Added show row (no individual episodes seen).`);
      }
    }

    // 3d. Process Watchlist Series
    console.log('\nProcessing Watchlist TV Shows...');
    for (const s of watchlistSeries) {
      const resolved = await resolver.resolve(s.internalId, s.title, s.year, true, s.imdb);
      csvRows.push({
        imdb_id: resolved.imdbId,
        tmdb_id: resolved.tmdbId,
        type: 'show',
        watchlisted_at: formatIsoDate(s.watchlistedAt) || 'unknown',
        title: s.title
      });
    }

    // 4. Output CSV
    console.log('\nWriting output CSV...');
    CsvWriter.write(csvRows, outputPath);

    console.log('\n==================================================');
    console.log('         EXPORT COMPLETED SUCCESSFULLY             ');
    console.log(`Output: ${outputPath}`);
    console.log('==================================================');

  } catch (error) {
    console.error('\nFatal Export Error:', error);
    process.exit(1);
  }
}

main();
