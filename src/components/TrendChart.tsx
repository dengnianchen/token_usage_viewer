import { useMemo } from 'react'
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import type { DailyUsageByModel, HourlyUsageByModel } from '../types'
import { MODEL_COLORS } from '../constants'

interface Props {
  data: DailyUsageByModel[] | HourlyUsageByModel[]
  models: string[]
  isHourly?: boolean
  loading: boolean
}

const QUOTA_PER_DOLLAR = 500_000

export default function TrendChart({ data, models, isHourly = false, loading }: Props) {
  if (loading) {
    return (
      <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100 animate-pulse-fast">
        <div className="h-4 bg-gray-200 rounded w-40 mb-4" />
        <div className="h-64 bg-gray-100 rounded" />
      </div>
    )
  }

  const title = isHourly ? '每小时用量趋势' : '每日用量趋势'
  const firstItem = data[0]
  const dataKey = firstItem && 'hour' in firstItem ? 'hour' : 'date'

  // 48 小时模式下每 2 个标签显示一个，避免重叠
  const showLabelEvery = data.length > 24 ? 2 : 1

  // 转换为花费数据
  const costData = useMemo(() => data.map(item => {
    const result: Record<string, string | number> = { [dataKey]: item[dataKey] }
    for (const model of models) {
      const quota = (item[model] as number) || 0
      result[model] = quota / QUOTA_PER_DOLLAR
    }
    return result
  }), [data, models, dataKey])

  return (
    <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
      <h3 className="text-base font-semibold text-gray-800 mb-4">{title}</h3>
      {data.length === 0 ? (
        <div className="h-64 flex items-center justify-center text-gray-400">暂无数据</div>
      ) : (
        <ResponsiveContainer width="100%" height={300}>
          <AreaChart data={costData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis
              dataKey={dataKey}
              tick={{ fontSize: 12 }}
              stroke="#9ca3af"
              tickFormatter={(value, index) => (index % showLabelEvery === 0 ? value : '')}
            />
            <YAxis tick={{ fontSize: 12 }} stroke="#9ca3af" tickFormatter={(v) => '$' + v.toFixed(2)} />
            <Tooltip
              formatter={(value: number, name: string) => ['$' + value.toFixed(4), name]}
              labelFormatter={(label: string) => (isHourly ? `时间：${label}` : `日期：${label}`)}
              contentStyle={{ borderRadius: '8px', border: '1px solid #e5e7eb' }}
            />
            <Legend />
            {models.map((model, index) => (
              <Area
                key={model}
                type="linear"
                dataKey={model}
                stackId="1"
                stroke={MODEL_COLORS[index % MODEL_COLORS.length]}
                fill={MODEL_COLORS[index % MODEL_COLORS.length]}
                fillOpacity={0.6}
                isAnimationActive={false}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      )}
    </div>
  )
}
