---
name: recharts-chart-customization
description: Recharts 图表配置技巧 - 单位转换、外部标注、图表类型切换、多图表颜色同步
source: auto-skill
extracted_at: '2026-06-11T12:30:00.000Z'
---

# Recharts 图表配置技巧

## 当需要使用
- 需要将原始数据（如 tokens）转换为显示单位（如美元）
- 需要在饼图外部添加标注（模型名称 + 数值）
- 需要移除图表中的某些元素（如柱状图、图例）
- 需要自定义 Tooltip 显示格式

## 模式

### 1. 数据单位转换

在组件内部将原始数据转换为目标单位：

```typescript
const TOKENS_PER_DOLLAR = 500_000

// 在渲染前转换数据
const costData = data.map(item => ({
  ...item,
  cost: item.totalTokens / TOKENS_PER_DOLLAR,
}))

// 使用转换后的数据渲染图表
<LineChart data={costData}>
  <Line dataKey="cost" ... />
</LineChart>
```

**Why:** 保持原始数据不变，仅在展示层转换，便于复用和维护。

### 2. 饼图外部标注

使用 `label` 和 `labelLine` 属性在饼图圈外添加标注：

```typescript
<Pie
  data={pieData}
  cx="50%"
  cy="50%"
  innerRadius={60}
  outerRadius={100}
  dataKey="value"
  label={({ name, cost }) => `${name}: $${cost.toFixed(2)}`}
  labelLine={{ stroke: '#9ca3af', strokeWidth: 1 }}
>
  {pieData.map((_, index) => (
    <Cell key={index} fill={COLORS[index % COLORS.length]} />
  ))}
</Pie>
```

**Why:** `label` 接收数据项作为参数，可以格式化显示任意字段；`labelLine` 控制连接线和引线的样式。

### 3. Tooltip 自定义格式

使用 `formatter` 和 `labelFormatter` 自定义显示内容：

```typescript
<Tooltip
  formatter={(value: number) => ['$' + value.toFixed(4), '总花费']}
  labelFormatter={(label: string) => `日期：${label}`}
  contentStyle={{ borderRadius: '8px', border: '1px solid #e5e7eb' }}
/>
```

**Why:** `formatter` 返回 `[显示值，系列名称]` 数组；`labelFormatter` 格式化 X 轴标签。

### 4. 图表类型切换

从面积图切换到折线图（更简洁的视觉效果）：

```typescript
// 面积图
<AreaChart data={data}>
  <Area type="monotone" dataKey="value" stroke="#6366f1" fill="#6366f130" />
</AreaChart>

// 折线图
<LineChart data={data}>
  <Line type="monotone" dataKey="value" stroke="#6366f1" strokeWidth={2} dot={false} />
</LineChart>
```

**Why:** 折线图更适合显示趋势，`dot={false}` 隐藏数据点使图表更简洁。

### 4b. 堆叠面积图（按分类展示占比趋势）

将单条曲线改为按模型/分类堆叠的面积图，直观展示各部分的贡献占比：

```typescript
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'

const COLORS = [
  '#6366f1', '#8b5cf6', '#a78bfa', '#c4b5fd',
  '#3b82f6', '#60a5fa', '#93c5fd', '#bfdbfe',
  '#10b981', '#34d399', '#6ee7b7', '#a7f3d0',
]

// 数据结构：每个时间点包含多个模型的数值
// [{ date: '06-10', 'model-a': 100, 'model-b': 200 }, ...]

<AreaChart data={data}>
  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
  <XAxis dataKey="date" />
  <YAxis tickFormatter={(v) => '$' + v.toFixed(2)} />
  <Tooltip
    formatter={(value: number, name: string) => ['$' + value.toFixed(4), name]}
    labelFormatter={(label: string) => `日期：${label}`}
  />
  <Legend />
  {models.map((model, index) => (
    <Area
      key={model}
      type="monotone"
      dataKey={model}
      stackId="1"           // 关键：相同的 stackId 实现堆叠
      stroke={COLORS[index % COLORS.length]}
      fill={COLORS[index % COLORS.length]}
      fillOpacity={0.6}     // 半透明填充，堆叠时可见下层
      isAnimationActive={false}
    />
  ))}
</AreaChart>
```

**数据聚合模式：**

```typescript
// 按时间 + 模型二维聚合
function aggregateByTimeByModel(logs: LogEntry[]) {
  const modelSet = new Set<string>()
  const timeMap = new Map<string, Map<string, number>>()

  for (const log of logs) {
    const timeKey = formatDate(log.created_at)  // 如 'MM-DD' 或 'MM-DD HH:00'
    const model = log.model_name
    modelSet.add(model)

    if (!timeMap.has(timeKey)) timeMap.set(timeKey, new Map())
    const modelMap = timeMap.get(timeKey)!
    modelMap.set(model, (modelMap.get(model) || 0) + log.quota)
  }

  const models = [...modelSet].sort()
  const data = []

  for (const [timeKey, modelMap] of [...timeMap.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const item: Record<string, string | number> = { date: timeKey }
    for (const model of models) {
      item[model] = modelMap.get(model) || 0
    }
    data.push(item)
  }

  return { data, models }
}
```

**Why:** 
- `stackId="1"` 是关键属性，相同 stackId 的 Area 会堆叠在一起
- `fillOpacity={0.6}` 让堆叠的各层都可见
- 数据聚合使用 `Map<string, Map<string, number>>` 二维结构，外层按时间，内层按模型
- 模型列表从数据中动态提取并排序，确保颜色映射稳定

**How to apply:** 当需要展示"总量趋势 + 各部分占比"时，使用堆叠面积图替代单条曲线。适用于按模型、类别、渠道等维度拆分的时间序列数据。

### 5. 移除图表元素

移除不需要的图表组件：

```typescript
// 移除柱状图 - 直接删除对应的 Bar 组件和容器
// 移除图例 - 删除 <Legend /> 组件
// 移除渐变定义 - 删除 <defs> 块
```

**Why:** Recharts 基于组合模式，不需要的组件直接删除即可。

### 6. Y 轴格式化

使用 `tickFormatter` 自定义 Y 轴刻度显示：

```typescript
<YAxis
  tick={{ fontSize: 12 }}
  stroke="#9ca3af"
  tickFormatter={(v) => '$' + v.toFixed(2)}
/>
```

**Why:** 保持数据原始值不变，仅在显示时格式化。

### 7. 多图表颜色同步

当饼图和柱状图展示同一组数据时，使用相同的颜色数组和索引映射确保颜色一致：

```typescript
const COLORS = ['#6366f1', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#06b6d4', ...]

// 饼图数据
const pieData = data.map(d => ({
  name: d.model,
  value: d.totalTokens,
}))

// 柱状图数据 - 预先计算颜色
const barData = data.map((d, i) => ({
  name: d.model.length > 12 ? d.model.slice(0, 10) + '…' : d.model,
  fullName: d.model,
  avgTime: d.avgUseTime,
  color: COLORS[i % COLORS.length],  // 与饼图相同的颜色映射
}))

// 饼图
<Pie data={pieData}>
  {pieData.map((_, index) => (
    <Cell key={index} fill={COLORS[index % COLORS.length]} />
  ))}
</Pie>

// 柱状图 - 使用预计算的颜色
<Bar dataKey="avgTime">
  {barData.map((entry, index) => (
    <Cell key={index} fill={entry.color} />
  ))}
</Bar>
```

**Why:** 通过相同的数据顺序和索引取模运算，确保同一模型在两个图表中显示相同颜色，增强视觉关联性。

**How to apply:** 当需要在同一页面展示多个图表且数据来自同一源时，使用统一的颜色数组和索引映射规则。

## 完整示例

### 趋势图（只显示总花费）

```typescript
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'

const TOKENS_PER_DOLLAR = 500_000

export default function TrendChart({ data, isHourly = false, loading }: Props) {
  const costData = data.map(item => ({
    ...item,
    cost: item.totalTokens / TOKENS_PER_DOLLAR,
  }))

  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={costData}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
        <XAxis dataKey={isHourly ? 'hour' : 'date'} />
        <YAxis tickFormatter={(v) => '$' + v.toFixed(2)} />
        <Tooltip formatter={(value) => ['$' + value.toFixed(4), '总花费']} />
        <Legend />
        <Line type="monotone" dataKey="cost" stroke="#6366f1" strokeWidth={2} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  )
}
```

### 饼图（带外部标注）

```typescript
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'

const pieData = data.map(d => ({
  name: d.model,
  value: d.totalTokens,
  cost: d.totalTokens / TOKENS_PER_DOLLAR,
}))

<PieChart>
  <Pie
    data={pieData}
    cx="50%"
    cy="50%"
    innerRadius={60}
    outerRadius={100}
    dataKey="value"
    label={({ name, cost }) => `${name}: $${cost.toFixed(2)}`}
    labelLine={{ stroke: '#9ca3af', strokeWidth: 1 }}
  >
    {pieData.map((_, index) => (
      <Cell key={index} fill={COLORS[index % COLORS.length]} />
    ))}
  </Pie>
  <Tooltip formatter={(value) => [formatDollar(value), '总花费']} />
</PieChart>
```

## 常见问题

**Q: 饼图标注重叠怎么办？**
- 调整 `innerRadius` 和 `outerRadius` 改变饼图大小
- 使用 `paddingAngle` 增加扇区间隙
- 减少数据项数量或只显示 Top N

**Q: 如何自定义颜色？**
```typescript
const COLORS = ['#6366f1', '#f59e0b', '#10b981', '#ef4444', ...]
<Cell fill={COLORS[index % COLORS.length]} />
```

**Q: 如何让折线图更平滑？**
- 使用 `type="monotone"` 或 `type="natural"`
- 调整 `strokeWidth` 控制线条粗细
- 设置 `dot={false}` 隐藏数据点
