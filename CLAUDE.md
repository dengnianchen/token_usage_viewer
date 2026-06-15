# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Development (frontend + backend separately)
npm run server        # Backend: Express on :3001
npm run dev           # Frontend: Vite dev server on :5173 (proxies /api to :3001)
npm run dev:all       # Both together (server in background)
./start_server.sh     # Alternative: starts both with proper cleanup

# Production
npm run build         # TypeScript check + Vite build → dist/
npm run preview       # Preview the built frontend

# Data sync (standalone, no server needed)
tsx sync.ts           # One-shot sync from remote API
./sync.sh             # Shell wrapper for cron
```

## Environment

Requires `.env` with `BOYUE_KEY` set. The backend reads this via `dotenv/config`. Without it, sync is skipped but the server still runs (serving whatever is already in `data.db`).

## Architecture

Two-process architecture: a Node/Express backend (`server.ts`) and a React/Vite frontend (`src/`). In development, Vite proxies all `/api/*` requests to the backend at `:3001`. In production, the backend serves the built `dist/` as static files.

**Data flow:**
1. `sync.ts` (or `server.ts`'s `syncLogs()`) fetches from the remote API at `http://35.220.164.252:3888`, authenticating with `BOYUE_KEY`
2. Token logs are written to `data.db` (SQLite via `better-sqlite3`, WAL mode) with `INSERT OR IGNORE` deduplication on `request_id`
3. Usage overview is upserted as a single JSON blob in `usage_overview` (id=1)
4. Sync history is appended to `sync_logs`

**Sync modes:**
- **Server-embedded**: `server.ts` has `syncLogs()` but auto-sync is currently commented out — trigger manually via `POST /api/sync/trigger`
- **Standalone cron**: `sync.ts` runs independently; the UI's sync panel can toggle the cron entry (hardcoded path `/home/dengnianchen/projects/token_usage_viewer/sync.sh`) via `POST /api/sync/cron/toggle`

**Frontend (`src/`):**
- `App.tsx` — root component; owns all data fetching, time-range filtering, and aggregation (by day, by hour, by model) computed via `useMemo`
- `api.ts` — thin fetch wrappers for all backend endpoints
- `types.ts` — shared TypeScript interfaces
- Components: `UsageOverviewCards`, `TrendChart` (Recharts), `ModelStats`, `LogTable`, `SyncLogModal`

**Key API endpoints served by `server.ts`:**
- `GET /api/usage/token/` — returns cached usage overview from DB
- `GET /api/log/token` — returns all token logs from DB
- `GET /api/sync/status` — current log count + syncing flag
- `POST /api/sync/trigger` — manually trigger a sync
- `GET /api/sync/logs` — last 50 sync history entries
- `GET/POST /api/sync/cron/status|toggle` — read/write the system crontab
