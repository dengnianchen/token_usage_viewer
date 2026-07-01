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
import { MODEL_COLORS } from '../constants'  // 共享颜色常量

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
      type="linear"           // linear = 折线，monotone = 曲线
      dataKey={model}
      stackId="1"             // 关键：相同的 stackId 实现堆叠
      stroke={MODEL_COLORS[index % MODEL_COLORS.length]}
      fill={MODEL_COLORS[index % MODEL_COLORS.length]}
      fillOpacity={0.6}       // 半透明填充，堆叠时可见下层
      isAnimationActive={false}
    />
  ))}
</AreaChart>
```

**曲线 vs 折线：**
- `type="monotone"` - 平滑曲线，适合展示趋势
- `type="linear"` - 直线连接，更精确反映数据变化点

**数据聚合模式（按 quota 降序排序模型）：**

```typescript
// 按时间 + 模型二维聚合，模型按 quota 降序排列
function aggregateByTimeByModel(logs: LogEntry[]) {
  const modelQuota = new Map<string, number>()  // 累计每个模型的总 quota
  const timeMap = new Map<string, Map<string, number>>()

  for (const log of logs) {
    const timeKey = formatDate(log.created_at)  // 如 'MM-DD' 或 'MM-DD HH:00'
    const model = log.model_name

    // 累计每个模型的总 quota（用于排序）
    modelQuota.set(model, (modelQuota.get(model) || 0) + log.quota)

    if (!timeMap.has(timeKey)) timeMap.set(timeKey, new Map())
    const modelMap = timeMap.get(timeKey)!
    modelMap.set(model, (modelMap.get(model) || 0) + log.quota)
  }

  // 按 quota 降序排列模型（确保颜色映射一致）
  const models = [...modelQuota.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([model]) => model)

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
- `type="linear"` 使用直线连接数据点，`type="monotone"` 使用平滑曲线
- 数据聚合使用 `Map<string, Map<string, number>>` 二维结构，外层按时间，内层按模型
- **模型按 quota 降序排列**，确保用量最大的模型始终获得第一个颜色，与分布图保持一致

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

当多个图表（趋势图、饼图、柱状图）展示同一组模型数据时，需要确保颜色一致：

**步骤 1：创建共享颜色常量文件**

```typescript
// src/constants.ts
export const MODEL_COLORS = [
  '#6366f1', // indigo
  '#f59e0b', // amber
  '#10b981', // emerald
  '#ef4444', // red
  '#8b5cf6', // violet
  '#06b6d4', // cyan
  '#f97316', // orange
  '#ec4899', // pink
  '#14b8a6', // teal
  '#a855f7', // purple
]
```

**步骤 2：所有图表组件导入同一颜色数组**

```typescript
// TrendChart.tsx
import { MODEL_COLORS } from '../constants'

// ModelStats.tsx
import { MODEL_COLORS } from '../constants'
```

**步骤 3：确保模型排序一致（按 quota 降序）**

```typescript
// 在聚合函数中，按 quota 降序排列模型
const models = [...modelQuota.entries()]
  .sort((a, b) => b[1] - a[1])  // 降序：用量最大的排前面
  .map(([model]) => model)

// 这样用量最大的模型始终获得 MODEL_COLORS[0]
```

**步骤 4：在图表中使用统一的颜色映射**

```typescript
// 趋势图 - 按 models 数组顺序
{models.map((model, index) => (
  <Area
    key={model}
    stroke={MODEL_COLORS[index % MODEL_COLORS.length]}
    fill={MODEL_COLORS[index % MODEL_COLORS.length]}
  />
))}

// 饼图 - 数据已按 quota 降序排列
{pieData.map((_, index) => (
  <Cell key={index} fill={MODEL_COLORS[index % MODEL_COLORS.length]} />
))}

// 柱状图 - 数据已按 quota 降序排列
{barData.map((entry, index) => (
  <Cell key={index} fill={MODEL_COLORS[index % MODEL_COLORS.length]} />
))}
```

**Why:**
- 共享常量文件避免颜色定义分散在多个组件中
- 按 quota 降序排序确保同一模型在所有图表中获得相同的颜色索引
- 用量最大的模型始终使用第一个颜色（如 indigo），视觉上更突出

**How to apply:** 当需要在同一页面展示多个图表且数据来自同一源时：
1. 创建 `constants.ts` 定义 `MODEL_COLORS`
2. 所有图表组件导入同一颜色数组
3. 数据聚合时按 quota 降序排列模型
4. 使用 `index % MODEL_COLORS.length` 映射颜色

**步骤 5：当图表排序不同时，使用 Map 绑定颜色到模型名**

当不同图表按不同维度排序（如饼图按 quota、柱状图按延迟），数组索引会不一致，导致同一模型颜色不同。此时用 Map 绑定：

```typescript
// 基于 data 的固定顺序（如 quota 降序）建立 model → color 映射
const modelColorMap = new Map<string, string>()
data.forEach((d, i) => {
  modelColorMap.set(d.model, MODEL_COLORS[i % MODEL_COLORS.length])
})

// 饼图 - 按 quota 降序，直接用 map 查
{pieData.map((entry) => (
  <Cell key={entry.name} fill={
    entry.name === '其他' ? '#9ca3af' : modelColorMap.get(entry.name) || MODEL_COLORS[0]
  } />
))}

// 柱状图 - 按延迟降序，颜色仍从 map 取
const barData = [...data]
  .sort((a, b) => b.avgUseTime - a.avgUseTime)
  .map((d) => ({
    ...d,
    color: modelColorMap.get(d.model) || MODEL_COLORS[0],
  }))

// 表格 - 同样从 map 取
<span style={{ backgroundColor: modelColorMap.get(m.model) }} />
```

**Why:** 排序不同会导致数组索引错位。Map 将颜色与模型名绑定，无论数据如何排序，颜色始终一致。

**How to apply:** 当同一组件内多个图表/表格对数据有不同排序时，不要用数组索引取颜色，改用 `Map<string, string>` 绑定。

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

### 8. 饼图合并小占比项为"其他"

当模型数量多时，占比很小的扇区难以辨认。将低于阈值的项合并为"其他"：

```typescript
const totalQuota = data.reduce((s, d) => s + d.quota, 0)
const threshold = totalQuota * 0.02  // 2% 阈值
const mainItems = data.filter(d => d.quota >= threshold)
const otherItems = data.filter(d => d.quota < threshold)
const otherQuota = otherItems.reduce((s, d) => s + d.quota, 0)

const pieData = [
  ...mainItems.map(d => ({ name: d.model, value: d.quota })),
  ...(otherItems.length > 0 ? [{ name: '其他', value: otherQuota }] : []),
]

// "其他"用灰色区分
{pieData.map((entry) => (
  <Cell key={entry.name} fill={
    entry.name === '其他' ? '#9ca3af' : modelColorMap.get(entry.name) || MODEL_COLORS[0]
  } />
))}
```

**Why:** 减少视觉噪音，让主要模型更突出。"其他"用灰色（`#9ca3af`）与正常颜色区分。

**How to apply:** 当饼图扇区超过 8-10 个时，考虑合并小占比项。阈值通常设为 2%-5%。

### 9. 水平柱状图显示所有标签 + 动态高度

当模型数量多时，Y 轴标签会被压缩隐藏。需要强制显示所有标签并动态调整图表高度：

```typescript
<ResponsiveContainer width="100%" height={Math.max(280, barData.length * 40)}>
  <BarChart data={barData} layout="vertical" margin={{ left: 100, right: 40 }}>
    <YAxis
      type="category"
      dataKey="name"
      tick={{ fontSize: 11 }}
      width={100}
      interval={0}   // 关键：强制显示所有标签
    />
    <Bar dataKey="avgTime" barSize={20} radius={[0, 4, 4, 0]}
      label={{ position: 'right', formatter: (v: number) => v.toFixed(1) + 's', fontSize: 11, fill: '#6b7280' }}
    />
  </BarChart>
</ResponsiveContainer>
```

**Why:**
- `interval={0}` 强制 Y 轴显示每个标签（默认会跳过）
- `height={Math.max(280, barData.length * 40)}` 确保每个柱子有足够空间（至少 40px/行）
- `label={{ position: 'right' }}` 在柱子右侧显示数值

**How to apply:** 水平柱状图数据项超过 7 个时，使用动态高度 + `interval={0}`。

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
