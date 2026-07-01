import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts'
import type { ModelStat } from '../types'
import { MODEL_COLORS } from '../constants'

interface Props {
  data: ModelStat[]
  loading: boolean
}

const QUOTA_PER_DOLLAR = 500_000

function formatDollar(quota: number): string {
  const dollars = quota / QUOTA_PER_DOLLAR
  if (dollars >= 1_000_000) return '$' + (dollars / 1_000_000).toFixed(2) + 'M'
  if (dollars >= 1_000) return '$' + (dollars / 1_000).toFixed(1) + 'K'
  return '$' + dollars.toFixed(2)
}

function formatNumber(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(2) + 'M'
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K'
  return n.toLocaleString()
}

export default function ModelStats({ data, loading }: Props) {
  // Build a stable model → color map based on data order (quota desc)
  const modelColorMap = new Map<string, string>()
  data.forEach((d, i) => {
    modelColorMap.set(d.model, MODEL_COLORS[i % MODEL_COLORS.length])
  })

  if (loading) {
    return (
      <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100 animate-pulse-fast">
        <div className="h-4 bg-gray-200 rounded w-40 mb-4" />
        <div className="h-64 bg-gray-100 rounded" />
      </div>
    )
  }

  if (data.length === 0) {
    return (
      <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
        <h3 className="text-base font-semibold text-gray-800 mb-4">模型用量分布</h3>
        <div className="h-64 flex items-center justify-center text-gray-400">暂无数据</div>
      </div>
    )
  }

  const totalQuota = data.reduce((s, d) => s + d.quota, 0)
  const threshold = totalQuota * 0.02
  const mainItems = data.filter(d => d.quota >= threshold)
  const otherItems = data.filter(d => d.quota < threshold)
  const otherQuota = otherItems.reduce((s, d) => s + d.quota, 0)

  const pieData = [
    ...mainItems.map(d => ({
      name: d.model,
      value: d.quota,
    })),
    ...(otherItems.length > 0 ? [{ name: '其他', value: otherQuota }] : []),
  ]

  const barData = [...data]
    .sort((a, b) => {
      const tpsA = a.avgUseTime > 0 ? a.completionTokens / a.avgUseTime / a.count : 0
      const tpsB = b.avgUseTime > 0 ? b.completionTokens / b.avgUseTime / b.count : 0
      return tpsB - tpsA
    })
    .map((d) => {
      const tps = d.avgUseTime > 0 ? d.completionTokens / d.avgUseTime / d.count : 0
      return {
        name: d.model.length > 12 ? d.model.slice(0, 10) + '…' : d.model,
        fullName: d.model,
        tps,
        color: modelColorMap.get(d.model) || MODEL_COLORS[0],
      }
    })

  return (
    <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
      <h3 className="text-base font-semibold text-gray-800 mb-4">模型用量分布</h3>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div>
          <ResponsiveContainer width="100%" height={280}>
            <PieChart>
              <Pie
                data={pieData}
                cx="50%"
                cy="50%"
                innerRadius={60}
                outerRadius={100}
                paddingAngle={2}
                dataKey="value"
                label={({ name, value }) => {
                  const cost = value / QUOTA_PER_DOLLAR
                  return `${name}: $${cost.toFixed(2)}`
                }}
                labelLine={{ stroke: '#9ca3af', strokeWidth: 1 }}
                style={{ fontSize: 11 }}
                isAnimationActive={false}
              >
                {pieData.map((entry, index) => (
                  <Cell key={index} fill={entry.name === '其他' ? '#9ca3af' : modelColorMap.get(entry.name) || MODEL_COLORS[index % MODEL_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip
                formatter={(value: number) => [formatDollar(value), '总花费']}
                contentStyle={{ borderRadius: '8px', border: '1px solid #e5e7eb', fontSize: '12px' }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div>
          <ResponsiveContainer width="100%" height={Math.max(280, barData.length * 40)}>
            <BarChart data={barData} layout="vertical" margin={{ left: 100, right: 40 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis type="number" tick={{ fontSize: 11 }} stroke="#9ca3af" />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} stroke="#9ca3af" width={100} interval={0} />
              <Tooltip
                formatter={(value: number) => [value.toFixed(2) + ' tokens/s', '吞吐量']}
                labelFormatter={(label: string) => {
                  const item = barData.find(d => d.name === label)
                  return item?.fullName || label
                }}
                contentStyle={{ borderRadius: '8px', border: '1px solid #e5e7eb', fontSize: '12px' }}
              />
              <Bar dataKey="tps" barSize={20} radius={[0, 4, 4, 0]} isAnimationActive={false} label={{ position: 'right', formatter: (v: number) => v.toFixed(2), fontSize: 11, fill: '#6b7280' }}>
                {barData.map((entry, index) => (
                  <Cell key={index} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100">
              <th className="text-left py-2 px-3 text-gray-500 font-medium">模型</th>
              <th className="text-right py-2 px-3 text-gray-500 font-medium">请求数</th>
              <th className="text-right py-2 px-3 text-gray-500 font-medium">输入 Tokens</th>
              <th className="text-right py-2 px-3 text-gray-500 font-medium">输出 Tokens</th>
              <th className="text-right py-2 px-3 text-gray-500 font-medium">总花费 ($)</th>
              <th className="text-right py-2 px-3 text-gray-500 font-medium">平均耗时</th>
              <th className="text-right py-2 px-3 text-gray-500 font-medium">Tokens/s</th>
              <th className="text-right py-2 px-3 text-gray-500 font-medium">$/请求</th>
            </tr>
          </thead>
          <tbody>
            {data.map((m) => {
              const tokensPerSec = m.avgUseTime > 0 ? m.completionTokens / m.avgUseTime / m.count : 0
              const costPerReq = m.count > 0 ? m.quota / m.count / QUOTA_PER_DOLLAR : 0
              return (
              <tr key={m.model} className="border-b border-gray-50 hover:bg-gray-50">
                <td className="py-2 px-3">
                  <span className="inline-block w-2.5 h-2.5 rounded-full mr-2" style={{ backgroundColor: modelColorMap.get(m.model) || MODEL_COLORS[0] }} />
                  {m.model}
                </td>
                <td className="text-right py-2 px-3 text-gray-700">{m.count.toLocaleString()}</td>
                <td className="text-right py-2 px-3 text-gray-700">{formatNumber(m.promptTokens)}</td>
                <td className="text-right py-2 px-3 text-gray-700">{formatNumber(m.completionTokens)}</td>
                <td className="text-right py-2 px-3 font-medium text-gray-900">{formatDollar(m.quota)}</td>
                <td className="text-right py-2 px-3 text-gray-700">{m.avgUseTime.toFixed(1)}s</td>
                <td className="text-right py-2 px-3 text-gray-700">{tokensPerSec.toFixed(2)}</td>
                <td className="text-right py-2 px-3 text-gray-700">${costPerReq.toFixed(4)}</td>
              </tr>
              )
            })}
            <tr className="bg-gray-50 font-semibold">
              <td className="py-2 px-3 text-gray-900">总计</td>
              <td className="text-right py-2 px-3 text-gray-900">{data.reduce((s, m) => s + m.count, 0).toLocaleString()}</td>
              <td className="text-right py-2 px-3 text-gray-900">{formatNumber(data.reduce((s, m) => s + m.promptTokens, 0))}</td>
              <td className="text-right py-2 px-3 text-gray-900">{formatNumber(data.reduce((s, m) => s + m.completionTokens, 0))}</td>
              <td className="text-right py-2 px-3 text-gray-900">{formatDollar(data.reduce((s, m) => s + m.quota, 0))}</td>
              <td className="text-right py-2 px-3 text-gray-900">
                {(() => {
                  const totalCount = data.reduce((s, m) => s + m.count, 0)
                  if (totalCount === 0) return '0.0s'
                  const weightedAvg = data.reduce((s, m) => s + m.avgUseTime * m.count, 0) / totalCount
                  return weightedAvg.toFixed(1) + 's'
                })()}
              </td>
              <td className="text-right py-2 px-3 text-gray-900">
                {(() => {
                  const totalCompletionTokens = data.reduce((s, m) => s + m.completionTokens, 0)
                  const totalTime = data.reduce((s, m) => s + m.avgUseTime * m.count, 0)
                  return totalTime > 0 ? (totalCompletionTokens / totalTime).toFixed(2) : '0'
                })()}
              </td>
              <td className="text-right py-2 px-3 text-gray-900">
                {(() => {
                  const totalQuota = data.reduce((s, m) => s + m.quota, 0)
                  const totalCount = data.reduce((s, m) => s + m.count, 0)
                  return totalCount > 0 ? '$' + (totalQuota / totalCount / QUOTA_PER_DOLLAR).toFixed(4) : '$0.0000'
                })()}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}
