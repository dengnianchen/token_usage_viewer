---
name: time-range-data-granularity
description: 根据时间范围选择器动态切换数据聚合粒度（日/小时），支持 24h/48h 小时视图
source: auto-skill
extracted_at: '2026-06-11T02:40:06.419Z'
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

### 2. 定义数据类型
在 `types.ts` 中添加小时聚合数据类型：
```typescript
export interface HourlyUsage {
  hour: string        // 格式："HH:00"
  promptTokens: number
  completionTokens: number
  totalTokens: number
  quota: number       // 用于准确的花费计算（quota/500000 = $）
  count: number
}
```

**注意**：`quota` 字段必须包含在所有聚合数据类型中（`HourlyUsage` 和 `DailyUsage`），因为它是计算准确花费的唯一来源。不同模型的 token 单价不同，不能使用 `(prompt_tokens + completion_tokens) / 500000` 来计算花费。

### 3. 添加聚合函数
在 `App.tsx` 中添加按小时聚合函数，支持动态小时数：
```typescript
function aggregateByHour(logs: LogEntry[], hours: number = 24): HourlyUsage[] {
  const now = dayjs()
  const startTime = now.subtract(hours, 'hour')
  const map = new Map<string, HourlyUsage>()

  // 初始化所有小时的数据为 0
  for (let i = 0; i < hours; i++) {
    const hourTime = startTime.add(i, 'hour')
    const hour = hourTime.format('MM-DD HH:00')
    map.set(hour, {
      hour,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      quota: 0,         // 必须初始化 quota 为 0
      count: 0,
    })
  }

  // 聚合日志数据
  for (const log of logs) {
    const logTime = dayjs.unix(log.created_at)
    if (logTime.isBefore(startTime)) continue
    const hour = logTime.format('MM-DD HH:00')
    const existing = map.get(hour)
    if (existing) {
      existing.promptTokens += log.prompt_tokens
      existing.completionTokens += log.completion_tokens
      existing.totalTokens += log.prompt_tokens + log.completion_tokens
      existing.quota += log.quota   // 必须聚合 quota 字段
      existing.count += 1
    }
  }

  return [...map.values()]
}
```

**Why:**
- 生成完整的小时数据确保图表 X 轴连续，即使某些小时没有数据也能正确显示趋势
- 使用 `MM-DD HH:00` 格式支持跨天显示（如 48 小时模式）
- 动态 `hours` 参数支持 24h/48h 不同模式
- **重要**：初始化和聚合时都必须处理 `quota` 字段，否则趋势图会显示 NaN

### 4. 时间范围过滤逻辑
```typescript
const filteredLogs = useMemo(() => {
  if (timeRange === 'all') return allLogs
  const now = dayjs()
  let start: dayjs.Dayjs
  switch (timeRange) {
    case '24h':
      start = now.subtract(24, 'hour')
      break
    case '48h':
      start = now.subtract(48, 'hour')
      break
    case '7d':
      start = now.subtract(7, 'day').startOf('day')
      break
    case '30d':
      start = now.subtract(30, 'day').startOf('day')
      break
    default:
      return allLogs
  }
  const startUnix = start.unix()
  return allLogs.filter(log => log.created_at >= startUnix)
}, [allLogs, timeRange])
```

### 5. 计算派生状态
```typescript
const dailyUsage = useMemo(() => aggregateByDay(filteredLogs), [filteredLogs])
const hourlyUsage = useMemo(() => aggregateByHour(filteredLogs), [filteredLogs])
const isHourly = timeRange === '24h' || timeRange === '48h'
```

### 6. 传递数据到图表组件
```typescript
<TrendChart
  data={isHourly ? hourlyUsage : dailyUsage}
  isHourly={isHourly}
  loading={loading}
/>
```

### 7. 图表组件适配
在 `TrendChart.tsx` 中：
- 接收 `isHourly` 属性
- 动态切换标题：`isHourly ? '每小时用量趋势' : '每日用量趋势'`
- 动态选择数据键：`'hour' in firstItem ? 'hour' : 'date'`
- 小时模式下设置 X 轴间隔避免拥挤：`interval={isHourly ? 1 : 0}`
- 调整 Tooltip 标签格式

## 关键设计点

1. **补全缺失时间段**：小时聚合时生成完整 24 小时数据，避免图表跳跃
2. **类型安全**：使用联合类型 `DailyUsage[] | HourlyUsage[]`，通过类型守卫区分
3. **单一组件复用**：图表组件通过 `isHourly` 属性适配两种模式，避免代码重复
4. **小时视图范围**：24h/48h 使用小时粒度，7d/30d/all 使用天粒度，平衡数据密度与可读性
