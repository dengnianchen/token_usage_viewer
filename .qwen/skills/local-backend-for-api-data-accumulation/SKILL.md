---
name: local-backend-for-api-data-accumulation
description: Pattern for adding a local backend to accumulate data from rate-limited or pagination-restricted APIs
source: auto-skill
extracted_at: '2026-06-10T07:16:17.565Z'
---

# Local Backend for API Data Accumulation

## When to Use
- Remote API has hard limits on returned data (e.g., max 1000 records)
- Need to accumulate historical data over time
- Frontend-only architecture cannot persist data across sessions

## Pattern

### 1. Add Lightweight Local Backend
Use Express + better-sqlite3 (or similar) as a local caching layer:
```bash
npm install express better-sqlite3 dotenv
npm install -D @types/express @types/better-sqlite3 tsx
```

### 2. Database Schema with Deduplication

**Important:** Remote API IDs may be recycled (e.g., always 1-1000). Use a unique field from the remote data (like `request_id`) as the deduplication key:

```sql
CREATE TABLE IF NOT EXISTS records (
  id INTEGER,  -- Remote API's ID (may be recycled, NOT primary key)
  request_id TEXT UNIQUE,  -- Natural unique key for deduplication
  -- ... other fields
)
CREATE UNIQUE INDEX IF NOT EXISTS idx_request_id ON records(request_id);
```

**Critical:** Do NOT use `id INTEGER PRIMARY KEY` — in SQLite this makes `id` a unique key. When importing multiple data dumps where each dump has IDs starting from 1, the second import will fail because all `id` values conflict, even if `request_id` is unique.

Use `INSERT OR IGNORE` to skip duplicates and insert only new records:
```typescript
const insertStmt = db.prepare(`INSERT OR IGNORE INTO records ...`)
const insertMany = db.transaction((records) => {
  for (const r of records) insertStmt.run(r)
})
```

### 3. Periodic Sync with Graceful Error Handling
```typescript
import 'dotenv/config'

const SYNC_INTERVAL = 10 * 60 * 1000 // 10 minutes

async function sync() {
  // Fetch each endpoint independently - don't let one failure block others
  try {
    const logRes = await fetch(`${REMOTE_API}/logs`, { headers })
    if (logRes.ok) {
      const json = await logRes.json()
      insertMany(json.data)
    } else {
      console.error(`[sync] Log API returned HTTP ${logRes.status}`)
    }
  } catch (e) { /* handle */ }

  // Cache frequently-accessed data locally to avoid rate limits
  try {
    const usageRes = await fetch(`${REMOTE_API}/usage`, { headers })
    if (usageRes.ok) {
      usageCache = (await usageRes.json()).data
    }
  } catch (e) { /* handle */ }
}

sync() // Initial sync on startup
setInterval(sync, SYNC_INTERVAL)
```

### 4. Move Auth to Backend
- Remove auth from frontend (localStorage, user input)
- Store credentials in `.env` file, loaded via `dotenv/config`
- Backend handles all authenticated requests to remote API

### 5. Cache Remote Data Locally
For endpoints accessed on every page load (e.g., usage overview), cache the response in memory during sync rather than proxying every request. This avoids hitting rate limits from repeated frontend requests.

```typescript
let usageCache: any = null

// Sync populates cache
usageCache = (await usageRes.json()).data

// Endpoint serves from cache
app.get('/api/usage/token/', (_req, res) => {
  if (usageCache) {
    res.json({ code: true, data: usageCache })
  } else {
    res.status(503).json({ message: 'Waiting for sync...' })
  }
})
```

**Important:** In-memory cache is lost on server restart. For data that should survive restarts (and avoid re-fetching under rate limits), persist to a database table instead:
```sql
CREATE TABLE IF NOT EXISTS kv_store (key TEXT PRIMARY KEY, value TEXT, updated_at INTEGER)
```
```typescript
// Save during sync
db.prepare(`INSERT OR REPLACE INTO kv_store (key, value, updated_at) VALUES (?, ?, ?)`)
  .run('usage', JSON.stringify(usageData), Date.now())

// Load on startup
const row = db.prepare(`SELECT value FROM kv_store WHERE key = ?`).get('usage')
if (row) usageCache = JSON.parse(row.value)
```

### 6. Serve Static Files from Same Server
In production, serve the built frontend from the same Express server (no need for separate vite preview):
```typescript
import { existsSync } from 'fs'

const distPath = join(__dirname, 'dist')
if (existsSync(distPath)) {
  app.use(express.static(distPath))
  // Express 5 wildcard syntax: {*splat} not *
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(join(distPath, 'index.html'))
  })
}
```

### 7. Simplify Frontend API Calls
Remove auth headers from frontend fetch calls:
```typescript
// Before
const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })

// After
const res = await fetch(url) // Auth handled by backend
```

## Gotchas
- **Express 5 wildcard routes**: Use `/{*splat}` instead of `*` for catch-all routes
- **Rate limiting (429)**: Cache all remote data locally during sync; don't proxy every frontend request to remote API
- **node_modules permissions**: After `npm install`, binaries may need `chmod +x node_modules/.bin/*`
- **dotenv**: Import `dotenv/config` at the top of server.ts to load `.env` file automatically

## Example Commands
```json
{
  "scripts": {
    "server": "tsx server.ts",
    "dev": "vite",
    "dev:all": "npm run server & npm run dev"
  }
}
```

Run with `.env` file containing `BOYUE_KEY=xxx`, then `npm run server`.
