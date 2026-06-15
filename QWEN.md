# Token Usage Viewer

A dashboard for visualizing LLM API token consumption from the Boyue platform. Built with React + TypeScript + Tailwind CSS on the frontend, and Express + SQLite on the backend.

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  Frontend (Vite + React + Tailwind v4)                      │
│  - Port 5173 (dev)                                          │
│  - Proxies /api/* to backend                                │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│  Backend (Express + better-sqlite3)                         │
│  - Port 3001                                                │
│  - Serves API endpoints                                     │
│  - Stores data in data.db (SQLite)                          │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│  Data Sync (sync.ts / sync.sh)                              │
│  - Fetches from Boyue API (http://35.220.164.252:3888)      │
│  - Can run via cron (every 10 min) or manually              │
└─────────────────────────────────────────────────────────────┘
```

## Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | React 19, TypeScript 5.7, Tailwind CSS v4, Recharts |
| Build | Vite 6 |
| Backend | Express 5, better-sqlite3 |
| Runtime | Node.js with tsx (TypeScript execution) |

## Project Structure

```
token_usage_viewer/
├── src/                    # Frontend source
│   ├── components/         # React components
│   │   ├── TrendChart.tsx  # Stacked area chart for usage trends
│   │   ├── ModelStats.tsx  # Pie chart + bar chart + table for model stats
│   │   ├── LogTable.tsx    # Paginated log table
│   │   ├── UsageOverviewCards.tsx  # Overview cards
│   │   └── SyncLogModal.tsx        # Sync history modal
│   ├── App.tsx             # Main app component
│   ├── api.ts              # API client functions
│   ├── types.ts            # TypeScript type definitions
│   └── constants.ts        # Shared constants (model colors)
├── server.ts               # Express backend server
├── sync.ts                 # Standalone sync script
├── sync.sh                 # Shell wrapper for cron
├── start_server.sh         # Dev startup script (both servers)
├── data.db                 # SQLite database (gitignored)
└── .env                    # Environment variables (gitignored)
```

## Commands

### Development

```bash
# Start both frontend and backend
./start_server.sh
# or manually:
npm run dev:all

# Start only frontend (Vite dev server on port 5173)
npm run dev

# Start only backend (Express on port 3001)
npm run server
```

### Build

```bash
# Type check and build for production
npm run build

# Preview production build
npm run preview
```

### Data Sync

```bash
# Manual sync (requires BOYUE_KEY env var)
./sync.sh
# or
npx tsx sync.ts
```

### Cron Setup

The sync can be scheduled via cron (every 10 minutes):
```bash
*/10 * * * * /path/to/token_usage_viewer/sync.sh >> /path/to/token_usage_viewer/sync.log 2>&1
```

Or toggle via API:
```bash
# Enable cron
curl -X POST http://localhost:3001/api/sync/cron/toggle -H 'Content-Type: application/json' -d '{"enable": true}'

# Disable cron
curl -X POST http://localhost:3001/api/sync/cron/toggle -H 'Content-Type: application/json' -d '{"enable": false}'
```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/usage/token/` | Get usage overview (quota info) |
| GET | `/api/log/token` | Get all token logs |
| GET | `/api/sync/status` | Get sync status and total count |
| GET | `/api/sync/logs` | Get recent sync history |
| GET | `/api/sync/cron/status` | Check if cron is enabled |
| POST | `/api/sync/cron/toggle` | Enable/disable cron |
| POST | `/api/sync/trigger` | Manually trigger sync |

## Database Schema

### token_logs
Stores all API call logs. Deduplicated by `request_id`.

| Column | Type | Description |
|--------|------|-------------|
| id | INTEGER | Log ID from remote |
| created_at | INTEGER | Unix timestamp |
| model_name | TEXT | LLM model used |
| quota | INTEGER | Cost in quota units (500000 = $1) |
| prompt_tokens | INTEGER | Input tokens |
| completion_tokens | INTEGER | Output tokens |
| use_time | INTEGER | Response time in ms |
| request_id | TEXT | Unique request identifier |

### usage_overview
Persisted quota overview data.

### sync_logs
Sync history with timestamps and counts.

## Environment Variables

Create a `.env` file:
```bash
BOYUE_KEY=your_api_key_here
PORT=3001  # optional, defaults to 3001
```

## Development Notes

- **Type checking**: `npx tsc --noEmit`
- **Model colors**: Defined in `src/constants.ts` as `MODEL_COLORS`, shared between TrendChart and ModelStats for consistency
- **Time ranges**: 24h/48h show hourly data, 7d/30d/all show daily data
- **Quota conversion**: 500,000 quota units = $1 USD
- **Auto-refresh**: Frontend refreshes data every 10 minutes

## Git Ignore

The following are excluded from version control:
- `.env` - Contains API keys
- `data.db*` - SQLite database files
- `data_*.json` - Exported data files
- `sync.log` - Sync logs
- `node_modules/` - Dependencies
- `dist/` - Build output
