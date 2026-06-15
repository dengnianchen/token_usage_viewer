---
name: standalone-sync-with-cron
description: 创建独立同步脚本并使用系统 cron 定时执行，实现后端服务关闭时也能持续同步数据
source: auto-skill
extracted_at: '2026-06-11T11:45:00.000Z'
---

# 独立同步脚本与 Cron 定时任务

## 当需要使用
- 需要定时从远程 API 同步数据到本地数据库
- 希望后端服务关闭时也能持续同步
- 需要记录每次同步的详细信息便于排查问题
- 需要在前端提供同步日志查看功能

## 实现步骤

### 1. 创建独立同步脚本

创建 `sync.ts` 作为独立的可执行脚本：

```typescript
#!/usr/bin/env tsx
import Database from 'better-sqlite3'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const BOYUE_KEY = process.env.BOYUE_KEY || ''

if (!BOYUE_KEY) {
  console.error('错误：BOYUE_KEY 环境变量未设置')
  process.exit(1)
}

// 数据库连接
const db = new Database(join(__dirname, 'data.db'))

// 创建同步日志表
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

// 同步逻辑
async function syncLogs() {
  const syncStart = Math.floor(Date.now() / 1000)
  let logsFetched = 0, logsNew = 0, logsTotal = 0, usageUpdated = 0
  let success = 1, errorMessage = ''
  
  try {
    const beforeCount = db.prepare('SELECT COUNT(*) as c FROM token_logs').get().c
    
    // 获取日志数据
    const logRes = await fetch(`${REMOTE_API}/api/log/token`, { headers })
    const logJson = await logRes.json()
    logsFetched = logJson.data.length
    
    // 插入数据库
    insertMany(logJson.data)
    logsTotal = db.prepare('SELECT COUNT(*) as c FROM token_logs').get().c
    logsNew = logsTotal - beforeCount
    
    // 获取 usage 数据并持久化
    const usageRes = await fetch(`${REMOTE_API}/api/usage/token/`, { headers })
    const usageJson = await usageRes.json()
    upsertUsageStmt.run({ data: JSON.stringify(usageJson.data) })
    usageUpdated = 1
    
  } catch (e) {
    success = 0
    errorMessage = e instanceof Error ? e.message : String(e)
  } finally {
    // 记录同步日志
    db.prepare(`INSERT INTO sync_logs (...) VALUES (...)`).run({
      synced_at: syncStart,
      logs_fetched: logsFetched,
      logs_new: logsNew,
      logs_total: logsTotal,
      usage_updated: usageUpdated,
      success,
      error_message: errorMessage,
    })
    db.close()
    
    if (!success) process.exit(1)
  }
}

syncLogs()
```

**Why:** 独立脚本可以在后端服务关闭时通过 cron 独立执行，确保数据同步不中断。

### 2. 创建 Shell 包装脚本

创建 `sync.sh` 方便 cron 调用：

```bash
#!/bin/bash
# Token Usage Viewer 数据同步脚本

# 切换到项目目录
cd /home/dengnianchen/projects/token_usage_viewer

# 加载环境变量
if [ -f .env ]; then
  export $(cat .env | grep -v '^#' | xargs)
fi

# 执行同步
npx tsx sync.ts
```

添加执行权限：
```bash
chmod +x sync.sh
```

**Why:** Cron 环境变量有限，通过 shell 脚本显式加载 `.env` 文件确保环境变量可用。

### 3. 设置 Cron 定时任务

```bash
# 每 10 分钟执行一次
(crontab -l 2>/dev/null | grep -v "^#"; echo "*/10 * * * * /path/to/sync.sh >> /path/to/sync.log 2>&1") | crontab -
```

**Why:** 系统级 cron 比应用内 `setInterval` 更可靠，即使应用崩溃或重启也能继续执行。

### 4. 后端服务集成同步日志 API

在 `server.ts` 中添加：

```typescript
// 同步日志表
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

const getSyncLogsStmt = db.prepare('SELECT * FROM sync_logs ORDER BY synced_at DESC LIMIT 50')

// API 端点
app.get('/api/sync/logs', (_req, res) => {
  const logs = getSyncLogsStmt.all() as any[]
  res.json({ data: logs, success: true })
})
```

**Why:** 前端需要查看同步状态，确认数据是否正常更新。

### 5. 前端同步日志查看器

创建 `SyncLogModal.tsx` 组件：

```typescript
import { useState } from 'react'
import dayjs from 'dayjs'
import type { SyncLog } from '../types'

export default function SyncLogModal({ logs, loading }: Props) {
  const [isOpen, setIsOpen] = useState(false)
  
  if (!isOpen) {
    return (
      <button onClick={() => setIsOpen(true)} className="text-xs text-gray-500">
        同步日志
      </button>
    )
  }
  
  return (
    <div className="fixed inset-0 bg-black/50 z-50">
      <div className="bg-white rounded-xl max-w-4xl w-full max-h-[80vh]">
        {/* Header */}
        <h2>同步日志</h2>
        
        {/* Table */}
        <table>
          <thead>
            <tr>
              <th>同步时间</th>
              <th>状态</th>
              <th>获取</th>
              <th>新增</th>
              <th>总计</th>
              <th>Usage</th>
              <th>错误信息</th>
            </tr>
          </thead>
          <tbody>
            {logs.map(log => (
              <tr key={log.id}>
                <td>{dayjs.unix(log.synced_at).format('YYYY-MM-DD HH:mm:ss')}</td>
                <td>{log.success ? '成功' : '失败'}</td>
                <td>{log.logs_fetched}</td>
                <td>{log.logs_new > 0 ? `+${log.logs_new}` : log.logs_new}</td>
                <td>{log.logs_total}</td>
                <td>{log.usage_updated ? '✓' : '-'}</td>
                <td>{log.error_message || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
```

在 `App.tsx` 中集成：

```typescript
const [syncLogs, setSyncLogs] = useState<SyncLog[]>([])

useEffect(() => {
  fetchSyncLogs().then(setSyncLogs)
}, [])

// Footer 中添加
<SyncLogModal logs={syncLogs} loading={false} />
```

## 关键设计点

1. **同步日志持久化**：无论成功失败都记录到数据库，便于排查问题
2. **退出码**：同步失败时 `process.exit(1)`，cron 可以检测到失败
3. **日志轮转**：限制显示最近 50 条记录，避免数据库过大
4. **环境变量隔离**：独立脚本通过 shell 包装加载 `.env`，不依赖后端服务

## 验证命令

```bash
# 手动测试同步脚本
npx tsx sync.ts

# 查看 cron 配置
crontab -l

# 查看同步日志文件
tail -f sync.log

# 查看数据库中的同步记录
sqlite3 data.db "SELECT datetime(synced_at, 'unixepoch') as time, success, logs_new FROM sync_logs ORDER BY synced_at DESC LIMIT 10;"
```

## 常见问题

**Q: Cron 不执行怎么办？**
- 检查 cron 服务：`systemctl status cron`
- 查看系统日志：`grep CRON /var/log/syslog`
- 确保脚本有执行权限：`chmod +x sync.sh`
- 使用绝对路径

**Q: 同步失败如何通知？**
- 可以在 `sync.ts` 中添加 webhook 通知
- 或在 cron 中添加邮件通知：`MAILTO=your@email.com`

**Q: 如何停止定时同步？**
```bash
crontab -r  # 删除所有 cron 任务
# 或编辑 crontab 注释掉对应行
crontab -e
```
