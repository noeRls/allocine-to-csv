# Allocine to Trakt CSV Exporter

> [!WARNING]
> **EXCLUSIVELY VIBE CODED and not reviewed**
> 
> This codebase was created and maintained entirely by AI Pair-Programming agents based on "vibes" and direct user feedback. Code structure, configurations, and API interactions have not been reviewed or audit-checked by a human engineer. Proceed with appropriate vibes.

---

A TypeScript utility designed to fetch and export your complete **Allocine** user profile data (watched movies, watchlists, ratings, and series/episode progress) into a CSV file.

## 1. How to Use It

### Configuration

Create a `.env` file in the root directory (based on `.env.example`):
```env
# TMDB API Read Access Token (v4 auth JWT format starting with eyJ...)
IMDB_API_KEY=your_tmdb_jwt_here

# Complete Cookie header string retrieved from your browser when logged in to allocine.fr
ALLOCINE_COOKIE="uid_dm=...; GraphToken=eyJ..."
```

### Installation & Execution

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Build the project**:
   ```bash
   npm run build
   ```
3. **Start the exporter**:
   ```bash
   npm start
   ```

Upon completion, the final CSV will be outputted to **`allocine_export.csv`** in the root workspace folder. Show and episode mappings will be cached in `id-cache.json` to make future runs instant.

---

## 2. Output CSV Format

The output CSV conforms strictly to the following 9-column layout:

`imdb_id,type,watched_at,watchlisted_at,rating,rated_at,season,episode,title`

* **Movies**: Outputs `imdb_id` (IMDb ID), `type = movie`, `watched_at`, `watchlisted_at`, `rating` (1-10 scale), `rated_at`, and `title`.
* **Episodes**: Outputs `imdb_id` (representing the episode's own unique IMDb ID), `type = episode`, `watched_at`, `season`, `episode`, and `title` (containing only the parent show name).
* **Shows**: Outputs `imdb_id` (parent show IMDb ID), `type = show`, `watchlisted_at`, `rating` (1-10 scale), `rated_at`, and `title`.

### Sample Output CSV

```csv
imdb_id,type,watched_at,watchlisted_at,rating,rated_at,season,episode,title
tt31777964,movie,2026-02-04T23:14:57Z,,9,2026-02-04T23:14:57Z,,,Gourou
tt14693272,episode,2023-06-13T20:59:02Z,,,,1,1,Silo
tt17057038,episode,2023-06-13T20:59:02Z,,,,1,2,Silo
```
