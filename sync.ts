#!/usr/bin/env tsx
/**
 * 独立的数据同步脚本
 * 可通过 cron 定时执行，无需后端服务运行
 * 
 * 用法：
 *   tsx sync.ts
 *   node --loader tsx sync.ts
 *   或编译后：node sync.js
 */

import Database from 'better-sqlite3'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))

const REMOTE_API = 'http://35.220.164.252:3888'
const BOYUE_KEY = process.env.BOYUE_KEY || ''

if (!BOYUE_KEY) {
  console.error('错误：BOYUE_KEY 环境变量未设置')
  console.error('请设置环境变量后重试：export BOYUE_KEY=your_key_here')
  process.exit(1)
}

// --- Database ---
const dbPath = join(__dirname, 'data.db')
const db = new Database(dbPath)
db.pragma('journal_mode = WAL')

// 确保表结构存在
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

db.exec(`
  CREATE TABLE IF NOT EXISTS usage_overview (
    id INTEGER PRIMARY KEY,
    data TEXT NOT NULL
  )
`)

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

const upsertUsageStmt = db.prepare(`
  INSERT INTO usage_overview (id, data) VALUES (1, @data)
    ON CONFLICT(id) DO UPDATE SET data = @data
`)

const insertSyncLogStmt = db.prepare(`
  INSERT INTO sync_logs (synced_at, logs_fetched, logs_new, logs_total, usage_updated, success, error_message)
  VALUES (@synced_at, @logs_fetched, @logs_new, @logs_total, @usage_updated, @success, @error_message)
`)

const countStmt = db.prepare('SELECT COUNT(*) as count FROM token_logs')

// --- Sync ---
async function syncLogs() {
  console.log(`[sync] 开始同步数据...`)
  console.log(`[sync] 数据库：${dbPath}`)
  
  const syncStart = Math.floor(Date.now() / 1000)
  let logsFetched = 0
  let logsNew = 0
  let logsTotal = 0
  let usageUpdated = 0
  let success = 1
  let errorMessage = ''
  
  try {
    const beforeCount = (countStmt.get() as any).count
    
    // Fetch logs
    const logRes = await fetch(`${REMOTE_API}/api/log/token`, {
      headers: {
        'Accept': 'application/json',
        'Authorization': `Bearer ${BOYUE_KEY}`,
      },
    })
    if (!logRes.ok) {
      throw new Error(`Log API returned HTTP ${logRes.status}`)
    }
    
    const logJson = await logRes.json()
    if (!logJson.success || !Array.isArray(logJson.data)) {
      throw new Error('Log API returned invalid data')
    }
    
    logsFetched = logJson.data.length
    insertMany(logJson.data)
    logsTotal = (countStmt.get() as any).count
    logsNew = logsTotal - beforeCount
    
    console.log(`[sync] 获取到 ${logsFetched} 条日志，新增 ${logsNew} 条，数据库总计 ${logsTotal} 条`)

    // Fetch usage overview
    const usageRes = await fetch(`${REMOTE_API}/api/usage/token/`, {
      headers: {
        'Accept': 'application/json',
        'Authorization': `Bearer ${BOYUE_KEY}`,
      },
    })
    if (!usageRes.ok) {
      throw new Error(`Usage API returned HTTP ${usageRes.status}`)
    }
    
    const usageJson = await usageRes.json()
    if (!usageJson.code) {
      throw new Error('Usage API returned invalid data')
    }
    
    upsertUsageStmt.run({ data: JSON.stringify(usageJson.data) })
    usageUpdated = 1
    console.log(`[sync] Usage 数据已更新`)
    
    console.log(`[sync] 同步完成 ✓`)
  } catch (e) {
    success = 0
    errorMessage = e instanceof Error ? e.message : String(e)
    console.error('[sync] 错误:', errorMessage)
  } finally {
    // 记录同步日志
    insertSyncLogStmt.run({
      synced_at: syncStart,
      logs_fetched: logsFetched,
      logs_new: logsNew,
      logs_total: logsTotal,
      usage_updated: usageUpdated,
      success,
      error_message: errorMessage,
    })
    
    if (success) {
      console.log(`[sync] 同步日志已记录`)
    } else {
      console.log(`[sync] 失败记录已写入数据库`)
    }
    
    db.close()
    
    if (!success) {
      process.exit(1)
    }
  }
}

syncLogs()
