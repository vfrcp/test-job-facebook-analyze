# Facebook Analytics Backend

Backend service that imports Facebook profile data from CSV files into PostgreSQL and exposes three analytics endpoints.

## Quick Start

### Prerequisites

- Docker and Docker Compose

### Run with Docker Compose

```bash
# 1. Place CSV files in the data/ directory:
#    - data/accounts.csv
#    - data/posts.csv
#    - data/sources_for_followers.csv

# 2. Start everything (Postgres + app + auto-import):
docker compose up --build
```

The app starts on `http://localhost:3000`. On first launch it creates tables and imports CSVs automatically.

### Run without Docker

Requires Node.js 20+ and a running PostgreSQL instance.

```bash
# 1. Install dependencies
npm install

# 2. Configure database connection
cp .env.example .env
# edit .env with your Postgres credentials

# 3. Place CSV files in the data/ directory:
#    - data/accounts.csv
#    - data/posts.csv
#    - data/sources_for_followers.csv


# 4. Import CSV data
npm run import

# 5. Start the server
npm run start:dev
```

## API Endpoints

### 1. Leaderboard

Rank profiles by engagement quality, normalized by follower count.

```
GET /analytics/leaderboard?start_date=2023-01-01&end_date=2024-01-01&limit=10
```

| Parameter     | Required | Description                          |
|---------------|----------|--------------------------------------|
| `start_date`  | yes      | ISO date, inclusive                  |
| `end_date`    | yes      | ISO date, exclusive                  |
| `limit`       | no       | Number of results (default: 10)      |
| `offset`      | no       | Skip N results for pagination (default: 0) |
| `is_verified` | no       | Filter by verified status (`true`/`false`) |
| `restricted`  | no       | Filter by restricted field           |

**Metric:** `comments_per_1k_followers = (total_comments / followers_count) * 1000`

Response includes `total` (total matching profiles), `limit`, and `offset` for pagination. Profiles without follower data are included but ranked last.

### 2. Best Posting Time

Identify when a profile gets the strongest engagement, bucketed by day-of-week × hour.

```
GET /analytics/best-posting-time?profile_id=100068846905135&min_posts=2&limit=5
```

| Parameter    | Required | Description                                |
|--------------|----------|--------------------------------------------|
| `profile_id` | yes      | Facebook profile ID                        |
| `start_date` | no       | Filter posts from this date                |
| `end_date`   | no       | Filter posts until this date               |
| `min_posts`  | no       | Minimum posts per time slot (default: 2)   |
| `limit`      | no       | Number of top slots to return (default: 10)|

### 3. Consistency Score

Quantify how regular vs bursty a profile's posting behavior is.

```
GET /analytics/consistency?profile_id=100068846905135&start_date=2023-01-01&end_date=2024-01-01
```

| Parameter    | Required | Description             |
|--------------|----------|-------------------------|
| `profile_id` | yes      | Facebook profile ID     |
| `start_date` | yes      | ISO date, inclusive      |
| `end_date`   | yes      | ISO date, exclusive      |

**Metrics returned:**
- `activity_ratio` — fraction of days with at least one post
- `avg_gap_days` / `median_gap_days` — typical gap between consecutive posts
- `std_gap_days` — standard deviation of gaps (variability)
- `consistency_score` (0–100) — composite score where CV = std/mean of gaps. A score of 100 means perfectly even spacing; 0 means highly irregular.

Profiles with fewer than 3 posts return `null` for gap-based metrics with an explanatory message (2 posts produce only 1 gap, which is insufficient to measure variability).

## Testing

Tests require a running PostgreSQL instance. They create their own schema and seed data.

```bash
npm test
```

## Data Model

```
accounts.id  ←──  posts.profile_id
accounts._id ←──  sources_for_followers._id
```

- **accounts**: Facebook profiles (id, username, full_name, is_verified, restricted, ...)
- **posts**: individual posts with timestamps and comment counts
- **sources_for_followers**: follower counts linked to accounts via internal `_id`

## Error Handling

All endpoints return structured errors:

```json
{
  "error": "Profile not found: 999999",
  "code": "NOT_FOUND"
}
```

| Code            | HTTP | When                                      |
|-----------------|------|-------------------------------------------|
| `NOT_FOUND`     | 404  | Profile ID doesn't exist in the database  |
| `BAD_REQUEST`   | 400  | Invalid or missing query parameters       |
| `DB_UNAVAILABLE`| 503  | PostgreSQL connection refused              |
| `DB_ERROR`      | 500  | SQL query failed                          |
| `INTERNAL_ERROR`| 500  | Unhandled exception                       |
