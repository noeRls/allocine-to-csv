import fs from 'fs';

export interface CsvRow {
  imdb_id?: string;
  tmdb_id?: number;
  type: 'movie' | 'show' | 'season' | 'episode';
  watched_at?: string;
  watchlisted_at?: string;
  rating?: number;
  rated_at?: string;
  season?: number;
  episode?: number;
  title: string;
}

export class CsvWriter {
  private static escapeCsvField(val: any): string {
    if (val === null || val === undefined) {
      return '';
    }
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  public static write(rows: CsvRow[], outputPath: string): void {
    const headers = [
      'imdb_id',
      'tmdb_id',
      'type',
      'watched_at',
      'watchlisted_at',
      'rating',
      'rated_at',
      'season',
      'episode',
      'title'
    ];

    const lines: string[] = [];
    lines.push(headers.join(','));

    for (const row of rows) {
      const line = [
        this.escapeCsvField(row.imdb_id),
        this.escapeCsvField(row.tmdb_id),
        this.escapeCsvField(row.type),
        this.escapeCsvField(row.watched_at),
        this.escapeCsvField(row.watchlisted_at),
        this.escapeCsvField(row.rating),
        this.escapeCsvField(row.rated_at),
        this.escapeCsvField(row.season),
        this.escapeCsvField(row.episode),
        this.escapeCsvField(row.title)
      ].join(',');
      lines.push(line);
    }

    fs.writeFileSync(outputPath, lines.join('\n') + '\n', 'utf8');
    console.log(`Successfully wrote ${rows.length} rows to ${outputPath}`);
  }
}
