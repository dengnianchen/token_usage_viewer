import 'dotenv/config'
import express from 'express'
import Database from 'better-sqlite3'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { existsSync } from 'fs'
import { execSync } from 'child_process'

const __dirname = dirname(fileURLToPath(import.meta.url))

const REMOTE_API = 'http://35.220.164.252:3888'
const BOYUE_KEY = process.env.BOYUE_KEY || ''
const SYNC_INTERVAL = 10 * 60 * 1000 // 10 minutes
const PORT = Number(process.env.PORT) || 3001

// --- Database ---
const db = new Database(join(__dirname, 'data.db'))
db.pragma('journal_mode = WAL')
db.exec(`
  CREATE TABLE IF NOT EXISTS token_logs (
    id INTEGER,
    user_id INTEGER,
    created_at INTEGER,
    type INTEGER,
    content TEXT,
    username TEXT,
    token_name TEXT,
    model_name TEXT,
    quota INTEGER,
    prompt_tokens INTEGER,
    completion_tokens INTEGER,
    use_time INTEGER,
    is_stream INTEGER,
    channel INTEGER,
    channel_name TEXT,
    token_id INTEGER,
    "group" TEXT,
    ip TEXT,
    request_id TEXT UNIQUE,
    other TEXT
  )
`)

// Usage overview table (persisted)
db.exec(`
  CREATE TABLE IF NOT EXISTS usage_overview (
    id INTEGER PRIMARY KEY,
    data TEXT NOT NULL
  )
`)

// Sync logs table
db.exec(`
  CREATE TABLE IF NOT EXISTS sync_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    synced_at INTEGER NOT NULL,
    logs_fetched INTEGER NOT NULL,
    logs_new INTEGER NOT NULL,
    logs_total INTEGER NOT NULL,
    usage_updated INTEGER NOT NULL,
    success INTEGER NOT NULL,
    error_message TEXT
  )
`)

const insertStmt = db.prepare(`
  INSERT OR IGNORE INTO token_logs (
    id, user_id, created_at, type, content, username, token_name,
    model_name, quota, prompt_tokens, completion_tokens, use_time,
    is_stream, channel, channel_name, token_id, "group", ip, request_id, other
  ) VALUES (
    @id, @user_id, @created_at, @type, @content, @username, @token_name,
    @model_name, @quota, @prompt_tokens, @completion_tokens, @use_time,
    @is_stream, @channel, @channel_name, @token_id, @group, @ip, @request_id, @other
  )
`)

const insertMany = db.transaction((logs: any[]) => {
  for (const log of logs) {
    insertStmt.run({
      ...log,
      is_stream: log.is_stream ? 1 : 0,
    })
  }
})

const countStmt = db.prepare('SELECT COUNT(*) as count FROM token_logs')
const getUsageStmt = db.prepare('SELECT data FROM usage_overview WHERE id = 1')
const upsertUsageStmt = db.prepare(`
  INSERT INTO usage_overview (id, data) VALUES (1, @data)
    ON CONFLICT(id) DO UPDATE SET data = @data
`)
const getSyncLogsStmt = db.prepare('SELECT * FROM sync_logs ORDER BY synced_at DESC LIMIT 50')
const insertSyncLogStmt = db.prepare(`
  INSERT INTO sync_logs (synced_at, logs_fetched, logs_new, logs_total, usage_updated, success, error_message)
  VALUES (@synced_at, @logs_fetched, @logs_new, @logs_total, @usage_updated, @success, @error_message)
`)

// --- Usage cache ---
let usageCache: any = getUsageStmt.get() as any | null
if (usageCache) {
  usageCache = JSON.parse(usageCache.data)
  console.log('[db] Loaded usage overview from database')
}

// --- Sync ---
let syncing = false

async function syncLogs() {
  if (syncing) return
  syncing = true
  try {
    if (!BOYUE_KEY) {
      console.warn('[sync] BOYUE_KEY not set, skipping')
      return
    }

    const syncStart = Math.floor(Date.now() / 1000)
    let logsFetched = 0
    let logsNew = 0
    let logsTotal = 0
    let usageUpdated = 0
    let success = 1
    let errorMessage = ''

    // Fetch logs
    const logRes = await fetch(`${REMOTE_API}/api/log/token`, {
      headers: {
        'Accept': 'application/json',
        'Authorization': `Bearer ${BOYUE_KEY}`,
      },
    })
    if (!logRes.ok) {
      throw new Error(`Log API returned HTTP ${logRes.status}`)
    } else {
      const json = await logRes.json()
      if (json.success && Array.isArray(json.data)) {
        const beforeCount = (countStmt.get() as any).count
        insertMany(json.data)
        logsFetched = json.data.length
        logsTotal = (countStmt.get() as any).count
        logsNew = logsTotal - beforeCount
        console.log(`[sync] Fetched ${logsFetched} logs, total in DB: ${logsTotal}`)
      }
    }

    // Fetch usage overview
    const usageRes = await fetch(`${REMOTE_API}/api/usage/token/`, {
      headers: {
        'Accept': 'application/json',
        'Authorization': `Bearer ${BOYUE_KEY}`,
      },
    })
    if (!usageRes.ok) {
      console.error(`[sync] Usage API returned HTTP ${usageRes.status}`)
    } else {
      const json = await usageRes.json()
      if (json.code) {
        usageCache = json.data
        upsertUsageStmt.run({ data: JSON.stringify(json.data) })
        usageUpdated = 1
        console.log(`[sync] Usage data cached and persisted`)
      }
    }

    // Record sync log
    insertSyncLogStmt.run({
      synced_at: syncStart,
      logs_fetched: logsFetched,
      logs_new: logsNew,
      logs_total: logsTotal,
      usage_updated: usageUpdated,
      success,
      error_message: errorMessage,
    })
  } catch (e) {
    const errorMessage = e instanceof Error ? e.message : String(e)
    console.error('[sync] Error:', errorMessage)
    
    // Record failed sync log
    insertSyncLogStmt.run({
      synced_at: Math.floor(Date.now() / 1000),
      logs_fetched: 0,
      logs_new: 0,
      logs_total: (countStmt.get() as any).count,
      usage_updated: 0,
      success: 0,
      error_message: errorMessage,
    })
  } finally {
    syncing = false
  }
}

// --- Express ---
const app = express()
app.use(express.json())

// Get usage overview from database
app.get('/api/usage/token/', (_req, res) => {
  const row = getUsageStmt.get() as any | undefined
  if (row) {
    res.json({ code: true, message: '', data: JSON.parse(row.data) })
  } else {
    res.status(503).json({ code: false, message: 'Usage data not yet available, waiting for sync...', data: null })
  }
})

// Get all logs from local database
app.get('/api/log/token', (_req, res) => {
  const logs = db.prepare('SELECT * FROM token_logs ORDER BY created_at DESC').all() as any[]
  res.json({
    data: logs.map(log => ({ ...log, is_stream: !!log.is_stream })),
    message: '',
    success: true,
  })
})

// Sync status endpoint
app.get('/api/sync/status', (_req, res) => {
  const total = (countStmt.get() as any).count
  res.json({ total, syncing })
})

// Manual sync trigger
app.post('/api/sync/trigger', async (_req, res) => {
  await syncLogs()
  const total = (countStmt.get() as any).count
  res.json({ success: true, total })
})

// Get sync logs
app.get('/api/sync/logs', (_req, res) => {
  const logs = getSyncLogsStmt.all() as any[]
  res.json({
    data: logs.map(log => ({
      ...log,
      success: !!log.success,
    })),
    success: true,
  })
})

// Get cron status
app.get('/api/sync/cron/status', (_req, res) => {
  try {
    const cronList = execSync('crontab -l 2>/dev/null', { encoding: 'utf-8' })
    const isEnabled = cronList.includes('sync.sh')
    res.json({ enabled: isEnabled, success: true })
  } catch (e) {
    res.json({ enabled: false, success: true })
  }
})

// Toggle cron
app.post('/api/sync/cron/toggle', (_req, res) => {
  const { enable } = _req.body
  
  try {
    // 获取当前 crontab，如果不存在则返回空字符串
    let cronList = ''
    try {
      cronList = execSync('crontab -l 2>/dev/null', { encoding: 'utf-8' }).trim()
    } catch (e) {
      // no crontab 时返回空字符串
      cronList = ''
    }
    
    const cronLine = '*/10 * * * * /home/dengnianchen/projects/token_usage_viewer/sync.sh >> /home/dengnianchen/projects/token_usage_viewer/sync.log 2>&1'
    
    let newCron = ''
    if (enable) {
      // 启用：添加 cron 任务（如果不存在）
      const lines = cronList.split('\n').filter(line => line.trim())
      const hasSyncTask = lines.some(line => line.includes('sync.sh'))
      if (!hasSyncTask) {
        newCron = cronList ? `${cronList}\n${cronLine}` : cronLine
      } else {
        newCron = cronList
      }
    } else {
      // 禁用：移除 cron 任务
      newCron = cronList.split('\n').filter(line => !line.includes('sync.sh')).join('\n')
    }
    
    if (newCron.trim()) {
      execSync(`echo ${JSON.stringify(newCron)} | crontab -`)
    } else {
      execSync('crontab -r 2>/dev/null || true')
    }
    
    res.json({ success: true, enabled: enable })
  } catch (e) {
    res.status(500).json({ success: false, message: e instanceof Error ? e.message : String(e) })
  }
})

// Serve static files in production
const distPath = join(__dirname, 'dist')
if (existsSync(distPath)) {
  app.use(express.static(distPath))
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(join(distPath, 'index.html'))
  })
}

// --- Start ---
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`)
  if (!BOYUE_KEY) {
    console.warn('WARNING: BOYUE_KEY not set. Set it via environment variable to enable data sync.')
  }
  // Auto sync disabled for debugging
  // syncLogs()
  // setInterval(syncLogs, SYNC_INTERVAL)
})
