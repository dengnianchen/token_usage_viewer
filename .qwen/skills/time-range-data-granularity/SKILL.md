---
name: time-range-data-granularity
description: 根据时间范围选择器动态切换数据聚合粒度（日/小时），支持 24h/48h 小时视图
source: auto-skill
extracted_at: '2026-06-22T07:11:56.819Z'
---

## 目标
当用户选择"最近 24 小时"或"最近 48 小时"时，趋势图表显示每小时数据；选择其他时间范围（7 天、30 天、全部）时显示每日数据。

## 实现步骤

### 1. 定义时间范围类型
```typescript
type TimeRange = '24h' | '48h' | '7d' | '30d' | 'all'

const TIME_RANGES: { key: TimeRange; label: string }[] = [
  { key: '24h', label: '最近 24 小时' },
  { key: '48h', label: '最近 48 小时' },
  { key: '7d', label: '最近 7 天' },
  { key: '30d', label: '最近 30 天' },
  { key: 'all', label: '全部' },
]
```

### 2. 前端根据时间范围调用不同 API
```typescript
const getTimeRangeParams = (): { startTime: number; endTime: number } => {
  const now = dayjs()
  let startTime = 0
  const endTime = now.unix()

  switch (timeRange) {
    case '24h':
      startTime = now.subtract(24, 'hour').unix()
      break
    case '48h':
      startTime = now.subtract(48, 'hour').unix()
      break
    case '7d':
      startTime = now.subtract(7, 'day').unix()
      break
    case '30d':
      startTime = now.subtract(30, 'day').unix()
      break
    case 'all':
      startTime = 0
      break
  }

  return { startTime, endTime }
}

// 根据时间范围选择调用 by-hour 或 by-day
const isHourly = timeRange === '24h' || timeRange === '48h'
const statsPromise = isHourly
  ? fetchStatsByHour(startTime, endTime)
  : fetchStatsByDay(startTime, endTime)
```

### 3. 后端聚合 API 补全缺失时间段

**by-hour 接口**：生成完整的小时序列，缺失的小时填充 0
```typescript
// 生成所有小时标签
const allHours: string[] = []
const startDate = new Date((startTime + 8 * 3600) * 1000)
startDate.setUTCMinutes(0, 0, 0)
const endDate = new Date((endTime + 8 * 3600) * 1000)
endDate.setUTCMinutes(0, 0, 0)

const current = new Date(startDate)
while (current <= endDate) {
  const hour = String(current.getUTCHours()).padStart(2, '0')
  const month = String(current.getUTCMonth() + 1).padStart(2, '0')
  const day = String(current.getUTCDate()).padStart(2, '0')
  allHours.push(`${month}-${day} ${hour}:00`)
  current.setUTCHours(current.getUTCHours() + 1)
}

// 填充缺失小时为 0
const result = allHours.map(hour => {
  const item = hourMap.get(hour) || { hour, quota: 0, count: 0, avgUseTime: 0 }
  // ... 确保所有 model 都有值
  return item
})
```

**by-day 接口**：生成完整的日期序列，缺失的日期填充 0
```typescript
// 生成所有日期
const allDates: string[] = []
let startTs = startTime
if (startTs <= 0) {
  // "all" 模式：从数据库获取最早的数据时间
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

// 填充缺失日期为 0
const result = allDates.map(date => {
  const item = dateMap.get(date) || { date }
  for (const model of models) {
    if (item[model] === undefined) {
      item[model] = 0
    }
  }
  return item
})
```

**Why:**
- 服务端生成完整时间序列确保图表 X 轴连续，即使某些时间段没有数据也能正确显示趋势
- 前端只需渲染数据，不需要处理缺失时间段的逻辑
- 使用 UTC+8 时区确保日期/小时标签与用户预期一致
- "all" 模式下需要查询数据库获取最早数据时间作为起始点

### 4. 图表组件适配
在 `TrendChart.tsx` 中：
- 接收 `isHourly` 属性
- 动态切换标题：`isHourly ? '每小时用量趋势' : '每日用量趋势'`
- 动态选择数据键：`'hour' in firstItem ? 'hour' : 'date'`
- 小时模式下设置 X 轴间隔避免拥挤：`interval={isHourly ? 1 : 0}`
- 调整 Tooltip 标签格式

## 关键设计点

1. **服务端补全缺失时间段**：by-hour 和 by-day 接口都在服务端生成完整时间序列，缺失的时间段填充 0，确保图表连续
2. **前端简单化**：前端只负责渲染，不处理时间序列补全逻辑
3. **时区处理**：所有时间标签使用 UTC+8，通过 `datetime(created_at, 'unixepoch', '+8 hours')` 在 SQLite 中转换
4. **小时视图范围**：24h/48h 使用小时粒度，7d/30d/all 使用天粒度，平衡数据密度与可读性
