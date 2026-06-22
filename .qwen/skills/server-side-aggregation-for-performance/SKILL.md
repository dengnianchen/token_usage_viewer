---
name: server-side-aggregation-for-performance
description: 当日志数据量增长时，将聚合计算从前端迁移到后端 SQLite，添加分页 API 避免传输全部数据
source: auto-skill
extracted_at: '2026-06-15T03:15:00.000Z'
---

# 服务端聚合优化模式

## 适用场景
- 前端原本获取全部数据并在客户端做聚合计算
- 数据量持续增长（如日志条目与日俱增）
- 出现性能问题：网络传输大、前端内存占用高、计算耗时长

## 优化策略

### 1. 后端添加聚合 API 端点

使用 SQLite 的 `GROUP BY` 在服务端完成聚合，避免传输原始数据：

```typescript
// 按模型聚合
app.get('/api/stats/by-model', (_req, res) => {
  const startTime = _req.query.startTime ? Number(_req.query.startTime) : 0
  const endTime = _req.query.endTime ? Number(_req.query.endTime) : Number.MAX_SAFE_INTEGER

  const whereClause = startTime > 0 || endTime < Number.MAX_SAFE_INTEGER
    ? `WHERE created_at >= ${startTime} AND created_at <= ${endTime}`
    : ''

  const sql = `
    SELECT
      model_name as model,
      SUM(prompt_tokens) as promptTokens,
      SUM(completion_tokens) as completionTokens,
      SUM(quota) as quota,
      COUNT(*) as count,
      AVG(use_time) as avgUseTime
    FROM token_logs
    ${whereClause}
    GROUP BY model_name
    ORDER BY quota DESC
  `

  const stats = db.prepare(sql).all()
  res.json({ data: stats, success: true })
})
```

### 2. 时间序列聚合（按日/按小时）

对于堆叠图表，需要按时间 + 维度（如模型）二维聚合：

```typescript
app.get('/api/stats/by-day', (_req, res) => {
  // 1. 先获取模型排序（按总 quota 降序）
  const modelOrderSql = `
    SELECT model_name, SUM(quota) as total_quota
    FROM token_logs ${whereClause}
    GROUP BY model_name
    ORDER BY total_quota DESC
  `
  const models = db.prepare(modelOrderSql).all().map(m => m.model_name)

  // 2. 按日期 + 模型聚合
  const dailySql = `
    SELECT
      strftime('%m-%d', datetime(created_at, 'unixepoch', '+8 hours')) as date,
      model_name as model,
      SUM(quota) as quota
    FROM token_logs ${whereClause}
    GROUP BY date, model
    ORDER BY date ASC
  `
  const dailyData = db.prepare(dailySql).all()

  // 3. 生成完整日期序列（UTC+8）
  const allDates: string[] = []
  let startTs = startTime
  if (startTs <= 0) {
    // "all" 时间范围时，从数据库获取最早日期
    const earliest = db.prepare(`SELECT MIN(created_at) as min_ts FROM token_logs`).get() as any
    startTs = earliest?.min_ts || Math.floor(Date.now() / 1000)
  }
  const startDate = new Date((startTs + 8 * 3600) * 1000)
  startDate.setUTCHours(0, 0, 0, 0)
  const endDate = new Date((endTime + 8 * 3600) * 1000)
  endDate.setUTCHours(23, 59, 59, 999)

  const current = new Date(startDate)
  while (current <= endDate) {
    const month = String(current.getUTCMonth() + 1).padStart(2, '0')
    const day = String(current.getUTCDate()).padStart(2, '0')
    allDates.push(`${month}-${day}`)
    current.setUTCDate(current.getUTCDate() + 1)
  }

  // 4. 转换为前端需要的格式（每行一个日期，每列一个模型）
  const dateMap = new Map<string, Record<string, number>>()
  for (const row of dailyData) {
    if (!dateMap.has(row.date)) {
      dateMap.set(row.date, { date: row.date })
    }
    dateMap.get(row.date)![row.model] = row.quota
  }

  // 5. 基于完整日期序列构建结果，填充缺失日期和模型为 0
  const result = allDates.map(date => {
    const item = dateMap.get(date) || { date }
    for (const model of models) {
      if (item[model] === undefined) item[model] = 0
    }
    return item
  })

  res.json({ data: result, models, success: true })
})
```

**关键点：**
- 使用 `strftime` + `datetime` 进行时区转换（`+8 hours`）
- 返回 `models` 数组确保前端按正确顺序渲染
- **必须生成完整时间序列**：按日聚合时生成所有日期，按小时聚合时生成所有小时，确保图表 X 轴连续，用量为 0 的时间段也能正确显示
- 对于 "all" 时间范围（无 startTime），从数据库查询最早记录时间作为起始点
- 填充缺失值为 0，避免堆叠图表出现断层

### 3. 分页 API 替代全量获取

对于日志表格等需要展示原始数据的场景，添加分页端点：

```typescript
app.get('/api/logs', (_req, res) => {
  const page = Math.max(1, Number(_req.query.page) || 1)
  const pageSize = Math.min(100, Math.max(1, Number(_req.query.pageSize) || 20))
  const offset = (page - 1) * pageSize

  // 支持时间范围过滤
  const startTime = _req.query.startTime ? Number(_req.query.startTime) : 0
  const endTime = _req.query.endTime ? Number(_req.query.endTime) : Number.MAX_SAFE_INTEGER

  const whereClause = startTime > 0 || endTime < Number.MAX_SAFE_INTEGER
    ? `WHERE created_at >= ${startTime} AND created_at <= ${endTime}`
    : ''

  const total = (db.prepare(`SELECT COUNT(*) as count FROM token_logs ${whereClause}`).get() as any).count
  const logs = db.prepare(`SELECT * FROM token_logs ${whereClause} ORDER BY created_at DESC LIMIT ${pageSize} OFFSET ${offset}`).all()

  res.json({
    data: logs,
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    success: true,
  })
})
```

### 3b. 分页 + 筛选组合

当表格需要支持筛选（模型、分组、类型等）时，将筛选条件下推到 SQL：

```typescript
app.get('/api/logs', (_req, res) => {
  const page = Math.max(1, Number(_req.query.page) || 1)
  const pageSize = Math.min(100, Math.max(1, Number(_req.query.pageSize) || 20))
  const offset = (page - 1) * pageSize

  // 动态构建 WHERE 条件
  const conditions: string[] = []

  // 时间范围
  const startTime = _req.query.startTime ? Number(_req.query.startTime) : 0
  const endTime = _req.query.endTime ? Number(_req.query.endTime) : Number.MAX_SAFE_INTEGER
  if (startTime > 0) conditions.push(`created_at >= ${startTime}`)
  if (endTime < Number.MAX_SAFE_INTEGER) conditions.push(`created_at <= ${endTime}`)

  // 模型筛选
  const model = _req.query.model as string
  if (model) conditions.push(`model_name = '${model.replace(/'/g, "''")}'`)

  // 分组筛选（注意：group 是 SQL 保留字，需要引号）
  const group = _req.query.group as string
  if (group) conditions.push(`"group" = '${group.replace(/'/g, "''")}'`)

  // 类型筛选（流式/非流式）
  const stream = _req.query.stream as string
  if (stream === 'stream') conditions.push('is_stream = 1')
  if (stream === 'non-stream') conditions.push('is_stream = 0')

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

  const total = (db.prepare(`SELECT COUNT(*) as count FROM token_logs ${whereClause}`).get() as any).count
  const logs = db.prepare(`SELECT * FROM token_logs ${whereClause} ORDER BY created_at DESC LIMIT ${pageSize} OFFSET ${offset}`).all()

  // 返回筛选选项供前端下拉框使用
  const models = db.prepare(`SELECT DISTINCT model_name FROM token_logs ORDER BY model_name`).all() as any[]
  const groups = db.prepare(`SELECT DISTINCT "group" FROM token_logs WHERE "group" != '' ORDER BY "group"`).all() as any[]

  res.json({
    data: logs.map(log => ({ ...log, is_stream: !!log.is_stream })),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    filters: {
      models: models.map(m => m.model_name),
      groups: groups.map(g => g.group),
    },
    success: true,
  })
})
```

**前端适配：**

```typescript
// api.ts
export async function fetchLogs(params: {
  page?: number
  pageSize?: number
  startTime?: number
  model?: string
  group?: string
  stream?: 'stream' | 'non-stream'
}): Promise<PaginatedLogsResponse> {
  const searchParams = new URLSearchParams()
  if (params.page) searchParams.set('page', String(params.page))
  if (params.model) searchParams.set('model', params.model)
  if (params.group) searchParams.set('group', params.group)
  if (params.stream) searchParams.set('stream', params.stream)
  // ...

  const res = await fetch(`${API_BASE}/logs?${searchParams}`)
  return res.json()
}

// App.tsx - 筛选状态管理
const [selectedModel, setSelectedModel] = useState('')
const [selectedGroup, setSelectedGroup] = useState('')
const [selectedStream, setSelectedStream] = useState<'all' | 'stream' | 'non-stream'>('all')

// 筛选变化时重置页码
useEffect(() => {
  setCurrentPage(1)
}, [selectedModel, selectedGroup, selectedStream])

// 将筛选参数传给 API
const loadData = useCallback(async () => {
  const logsRes = await fetchLogs({
    page: currentPage,
    model: selectedModel || undefined,
    group: selectedGroup || undefined,
    stream: selectedStream === 'all' ? undefined : selectedStream,
  })
  setFilterModels(logsRes.filters.models)
  setFilterGroups(logsRes.filters.groups)
}, [currentPage, selectedModel, selectedGroup, selectedStream])
```

**关键点：**
- 使用数组动态构建 WHERE 条件，避免复杂的 if-else 嵌套
- SQL 注入防护：对字符串值使用 `replace(/'/g, "''")` 转义单引号
- 返回 `filters` 对象包含所有可选值，前端无需额外请求
- 筛选条件变化时重置页码到第 1 页
- `group` 是 SQL 保留字，需要用双引号包裹 `"group"`

### 4. 前端适配

**API 层：**
```typescript
export async function fetchStatsByModel(params?: {
  startTime?: number
  endTime?: number
}): Promise<{ data: ModelStat[]; success: boolean }> {
  const searchParams = new URLSearchParams()
  if (params?.startTime) searchParams.set('startTime', String(params.startTime))
  if (params?.endTime) searchParams.set('endTime', String(params.endTime))

  const res = await fetch(`${API_BASE}/stats/by-model?${searchParams}`)
  return res.json()
}
```

**组件层：**
- 删除前端聚合函数（`aggregateByModel`、`aggregateByDay` 等）
- 改为调用后端聚合 API，直接存储返回的聚合结果
- 分页组件接收 `currentPage`、`totalPages`、`onPageChange` props

```typescript
// App.tsx
const [modelStats, setModelStats] = useState<ModelStat[]>([])
const [dailyStats, setDailyStats] = useState<{ data: DailyUsageByModel[]; models: string[] }>({ data: [], models: [] })

const loadData = useCallback(async () => {
  const params = getTimeRangeParams(timeRange)
  const [modelStatsRes, dailyStatsRes, logsRes] = await Promise.all([
    fetchStatsByModel(params),
    fetchStatsByDay(params),
    fetchLogs({ page: currentPage, pageSize: 20, ...params }),
  ])
  
  if (modelStatsRes.success) setModelStats(modelStatsRes.data)
  if (dailyStatsRes.success) setDailyStats({ data: dailyStatsRes.data, models: dailyStatsRes.models })
  setLogs(logsRes.data)
  setTotalLogs(logsRes.pagination.total)
}, [timeRange, currentPage])
```

## 性能对比

| 指标 | 优化前（前端聚合） | 优化后（后端聚合） |
|------|-------------------|-------------------|
| 网络传输 | 全部日志（可能数万条） | 聚合结果（几十条）+ 当前页日志（20条） |
| 前端内存 | 存储全部日志 | 只存储当前页 + 聚合结果 |
| 计算位置 | 浏览器 JavaScript | SQLite（C 实现，更快） |
| 响应时间 | 随数据量线性增长 | 基本恒定（SQLite 索引优化） |

## 注意事项

1. **保留旧 API**：不要立即删除 `/api/log/token`（全量获取），可以标记为 deprecated，给前端迁移时间
2. **时间范围参数统一**：所有聚合 API 使用相同的 `startTime`/`endTime` 参数格式（Unix 时间戳）
3. **SQLite 时区处理**：使用 `datetime(created_at, 'unixepoch', '+8 hours')` 转换为本地时间
4. **分页边界检查**：`pageSize` 限制最大值（如 100），防止恶意请求
5. **前端状态管理**：时间范围切换时重置页码（`setCurrentPage(1)`）
6. **添加新 API 后必须重启服务器**：Express 路由在启动时注册，新增端点后需要重启 `tsx server.ts` 进程，否则新路径会被 SPA catch-all 路由（`/{*splat}`）拦截，返回 `index.html` 而非 JSON，导致前端报 `Unexpected token '<'` 错误
