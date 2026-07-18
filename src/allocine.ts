import fs from 'fs';
import path from 'path';

export interface AllocineMovie {
  id: string; // GraphQL ID
  internalId: number; // Allocine ID
  title: string;
  year?: number;
  watchedAt?: string;
  watchlistedAt?: string;
  rating?: number; // Base 5
  ratedAt?: string;
  imdb?: string;
}

export interface AllocineEpisode {
  id: string;
  number: number;
  title: string | null;
  seen: boolean;
}

export interface AllocineSeason {
  number: number;
  episodes: AllocineEpisode[];
}

export interface AllocineSeries {
  id: string; // GraphQL ID
  internalId: number; // Allocine ID
  title: string;
  year?: number;
  watchedAt?: string;
  watchlistedAt?: string;
  rating?: number; // Base 5
  ratedAt?: string;
  seasons?: AllocineSeason[];
  imdb?: string;
}

export class AllocineClient {
  private graphToken: string;

  constructor(cookiePath: string) {
    if (!fs.existsSync(cookiePath)) {
      throw new Error(`Cookie file not found at ${cookiePath}`);
    }
    const cookieStr = fs.readFileSync(cookiePath, 'utf8').trim();
    const match = /GraphToken=([^;]+)/.exec(cookieStr);
    if (!match) {
      throw new Error('Could not find GraphToken cookie in cookie.txt');
    }
    this.graphToken = match[1];
  }

  private async queryGraphQL<T>(operationName: string, query: string, variables: any = {}): Promise<T> {
    const res = await fetch('https://graph.allocine.fr/v1/public', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.graphToken}`,
        'Origin': 'https://mon.allocine.fr',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      },
      body: JSON.stringify({
        operationName,
        query,
        variables
      })
    });

    if (!res.ok) {
      throw new Error(`Allocine API responded with status ${res.status}: ${res.statusText}`);
    }

    const json = await res.json() as any;
    if (json.errors) {
      throw new Error(`GraphQL Errors: ${JSON.stringify(json.errors)}`);
    }

    return json.data as T;
  }

  /**
   * Paginates and fetches all movies based on action types.
   */
  public async getMovies(actions: string[]): Promise<AllocineMovie[]> {
    const query = `
      query GetMovies($actions: [UserSocialActionType], $first: Int, $after: String) {
        me {
          user {
            social {
              relatedEntities {
                movies(first: $first, after: $after, action: $actions) {
                  pageInfo {
                    endCursor
                    hasNextPage
                  }
                  edges {
                    node {
                      entity {
                        ... on Movie {
                          id
                          internalId
                          title
                          data {
                            productionYear
                            imdb
                          }
                        }
                      }
                      seenIt {
                        createdAt
                      }
                      wantToSee {
                        createdAt
                      }
                      opinion {
                        createdAt
                        content {
                          rating(base: 5)
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    `;

    const movies: AllocineMovie[] = [];
    let hasNextPage = true;
    let after: string | null = null;
    const pageSize = 50;

    console.log(`Fetching movies with actions: ${actions.join(', ')}...`);

    while (hasNextPage) {
      const resData: any = await this.queryGraphQL<any>('GetMovies', query, {
        actions,
        first: pageSize,
        after
      });

      const moviesData = resData?.me?.user?.social?.relatedEntities?.movies;
      if (!moviesData) {
        break;
      }

      for (const edge of moviesData.edges) {
        const node = edge.node;
        const entity = node?.entity;
        if (!entity) continue;

        movies.push({
          id: entity.id,
          internalId: entity.internalId,
          title: entity.title,
          year: entity.data?.productionYear || undefined,
          watchedAt: node.seenIt?.createdAt || node.opinion?.createdAt || undefined,
          watchlistedAt: node.wantToSee?.createdAt || undefined,
          rating: node.opinion?.content?.rating || undefined,
          ratedAt: node.opinion?.createdAt || undefined,
          imdb: entity.data?.imdb || undefined
        });
      }

      hasNextPage = moviesData.pageInfo?.hasNextPage || false;
      after = moviesData.pageInfo?.endCursor || null;
      console.log(`  Fetched ${movies.length} movies...`);
    }

    return movies;
  }

  /**
   * Paginates and fetches all TV shows based on status types.
   */
  public async getSeries(status: string[], includeProgression: boolean = false): Promise<AllocineSeries[]> {
    const query = `
      query GetSeries($status: [RelatedSeriesStatus!]!, $first: Int, $after: String) {
        me {
          user {
            social {
              relatedEntities {
                series(first: $first, after: $after, status: $status) {
                  pageInfo {
                    endCursor
                    hasNextPage
                  }
                  edges {
                    node {
                      entity {
                        ... on Series {
                          id
                          internalId
                          title
                          originalBroadcast {
                            firstAiredDate {
                              date
                            }
                          }
                          data {
                            imdb
                          }
                        }
                      }
                      seenIt {
                        createdAt
                      }
                      wantToSee {
                        createdAt
                      }
                      opinion {
                        createdAt
                        content {
                          rating(base: 5)
                        }
                      }
                      ${includeProgression ? `
                      progression {
                        globalPercent
                        remainingEpisodes
                        seasons {
                          season {
                            number
                          }
                          percent
                          episodesSeenStatus {
                            id
                            number
                            title
                            seen
                          }
                        }
                      }
                      ` : ''}
                    }
                  }
                }
              }
            }
          }
        }
      }
    `;

    const seriesList: AllocineSeries[] = [];
    let hasNextPage = true;
    let after: string | null = null;
    const pageSize = 50;

    console.log(`Fetching series with status: ${status.join(', ')}...`);

    while (hasNextPage) {
      const resData: any = await this.queryGraphQL<any>('GetSeries', query, {
        status,
        first: pageSize,
        after
      });

      const seriesData = resData?.me?.user?.social?.relatedEntities?.series;
      if (!seriesData) {
        break;
      }

      for (const edge of seriesData.edges) {
        const node = edge.node;
        const entity = node?.entity;
        if (!entity) continue;

        let year: number | undefined;
        const firstAired = entity.originalBroadcast?.firstAiredDate?.date;
        if (firstAired) {
          const match = /^(\d{4})/.exec(firstAired);
          if (match) {
            year = parseInt(match[1], 10);
          }
        }

        const seasons: AllocineSeason[] = [];
        if (includeProgression && node.progression?.seasons) {
          for (const sProg of node.progression.seasons) {
            if (!sProg.season || !sProg.episodesSeenStatus) continue;
            seasons.push({
              number: sProg.season.number,
              episodes: sProg.episodesSeenStatus.map((ep: any) => ({
                id: ep.id,
                number: ep.number,
                title: ep.title,
                seen: !!ep.seen
              }))
            });
          }
        }

        seriesList.push({
          id: entity.id,
          internalId: entity.internalId,
          title: entity.title,
          year,
          watchedAt: node.seenIt?.createdAt || node.opinion?.createdAt || undefined,
          watchlistedAt: node.wantToSee?.createdAt || undefined,
          rating: node.opinion?.content?.rating || undefined,
          ratedAt: node.opinion?.createdAt || undefined,
          seasons: includeProgression ? seasons : undefined,
          imdb: entity.data?.imdb || undefined
        });
      }

      hasNextPage = seriesData.pageInfo?.hasNextPage || false;
      after = seriesData.pageInfo?.endCursor || null;
      console.log(`  Fetched ${seriesList.length} shows...`);
    }

    return seriesList;
  }
}
