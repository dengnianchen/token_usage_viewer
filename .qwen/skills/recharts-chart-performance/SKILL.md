---
name: recharts-chart-performance
description: Recharts 图表性能优化 - 禁用动画避免卡顿，useMemo 防止不必要的重渲染
source: auto-skill
extracted_at: '2026-06-11T14:30:00.000Z'
---

# Recharts 图表性能优化

## 当需要使用
- 图表在数据更新时出现卡顿或闪烁
- 多个图表依次播放动画导致视觉不同步
- 组件每次渲染都重新计算派生数据，触发不必要的图表重绘
- 页面加载时图表动画顺序执行，体验不流畅

## 问题表现

**卡顿原因：**
1. 每次组件渲染时，派生数据（如单位转换后的数据）都重新创建新数组
2. Recharts 检测到数据引用变化，触发图表重新渲染和动画
3. 多个图表同时存在时，动画依次播放，总耗时很长

**典型症状：**
- 趋势图先动一下 → 柱状图动画播放 → 饼图动画播放 → 趋势图继续动画
- 每次切换时间范围时页面明显卡顿

## 解决方案

### 1. 禁用图表动画

在所有图表组件上设置 `isAnimationActive={false}`：

```typescript
// 折线图/面积图
<Line
  type="monotone"
  dataKey="cost"
  stroke="#6366f1"
  isAnimationActive={false}
/>

// 饼图
<Pie
  data={pieData}
  dataKey="value"
  isAnimationActive={false}
/>

// 柱状图
<Bar
  dataKey="avgTime"
  isAnimationActive={false}
/>
```

**Why:** 禁用动画后图表立即渲染完成，避免：
- 动画过程中的卡顿感
- 多个图表动画不同步
- 数据更新时的重复动画

**效果对比：**
- 有动画：0.5s-1s 渐变动画，多次触发
- 无动画：立即渲染，视觉流畅

### 2. 使用 useMemo 缓存派生数据

将每次渲染都重新计算的数据用 `useMemo` 缓存：

```typescript
import { useMemo } from 'react'

const TOKENS_PER_DOLLAR = 500_000

export default function TrendChart({ data, loading }: Props) {
  // ❌ 错误：每次渲染都创建新数组，触发图表重绘
  // const costData = data.map(item => ({
  //   ...item,
  //   cost: item.totalTokens / TOKENS_PER_DOLLAR,
  // }))

  // ✅ 正确：只有 data 变化时才重新计算
  const costData = useMemo(() => data.map(item => ({
    ...item,
    cost: item.totalTokens / TOKENS_PER_DOLLAR,
  })), [data])

  return <LineChart data={costData}>...</LineChart>
}
```

**Why:** React 严格模式下组件可能渲染多次，`useMemo` 确保：
- 数据引用稳定，避免 Recharts 误判数据变化
- 减少不必要的计算开销
- 配合禁用的动画，实现瞬间渲染

### 3. 完整优化示例

```typescript
import { useMemo } from 'react'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'

const TOKENS_PER_DOLLAR = 500_000

export default function TrendChart({ data, loading }: Props) {
  const costData = useMemo(() => data.map(item => ({
    ...item,
    cost: item.totalTokens / TOKENS_PER_DOLLAR,
  })), [data])

  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={costData}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
        <XAxis dataKey="date" />
        <YAxis tickFormatter={(v) => '$' + v.toFixed(2)} />
        <Tooltip formatter={(value) => ['$' + value.toFixed(4), '总花费']} />
        <Line
          type="monotone"
          dataKey="cost"
          stroke="#6366f1"
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}  // 禁用动画
        />
      </LineChart>
    </ResponsiveContainer>
  )
}
```

## 验证方法

1. **React DevTools Profiler**：
   - 观察组件渲染次数
   - 检查 `costData` 是否每次都变化

2. **浏览器性能面板**：
   - 录制页面加载过程
   - 查看是否有密集的 JS 执行和样式重计算

3. **视觉检查**：
   - 切换时间范围时图表是否立即显示
   - 多个图表是否同时出现（而非依次动画）

## 何时保留动画

如果希望保留动画效果（如演示场景），可以：
- 仅在首次加载时播放动画：`isAnimationActive={firstLoad}`
- 缩短动画时长：`animationDuration={300}`
- 使用 `animationEasing="ease-out"` 让动画更自然

但对于数据密集型仪表盘，禁用动画通常是更好的选择。
