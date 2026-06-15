interface Props {
  data: any
  loading: boolean
}

const TOKENS_PER_DOLLAR = 500_000

function formatNumber(n: number): string {
  if (n >= 1_000_000_000) return (n / 1_000_000_000).toFixed(2) + 'B'
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(2) + 'M'
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K'
  return n.toLocaleString()
}

function formatDollar(tokens: number): string {
  const dollars = tokens / TOKENS_PER_DOLLAR
  return `$${dollars.toFixed(2)}`
}

export default function UsageOverviewCards({ data, loading }: Props) {
  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map(i => (
          <div key={i} className="bg-white rounded-xl p-5 shadow-sm animate-pulse-fast">
            <div className="h-4 bg-gray-200 rounded w-20 mb-3" />
            <div className="h-8 bg-gray-200 rounded w-32" />
          </div>
        ))}
      </div>
    )
  }

  if (!data) return null

  const usedPercent = data.total_granted > 0
    ? ((data.total_used / data.total_granted) * 100).toFixed(1)
    : '0'

  const cards = [
    { label: '账户', value: data.name, sub: data.unlimited_quota ? '无限额度' : '' },
    { label: '总额度', value: formatDollar(data.total_granted), sub: formatNumber(data.total_granted) },
    { label: '已使用', value: formatDollar(data.total_used), sub: formatNumber(data.total_used) },
    { label: '剩余可用', value: formatDollar(data.total_available), sub: formatNumber(data.total_available) },
  ]

  const barColor = Number(usedPercent) > 90 ? 'bg-red-500' : Number(usedPercent) > 70 ? 'bg-amber-500' : 'bg-emerald-500'

  return (
    <div>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {cards.map((c) => (
          <div key={c.label} className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
            <p className="text-sm text-gray-500 mb-1">{c.label}</p>
            <p className="text-2xl font-bold text-gray-900">{c.value}</p>
            {c.sub && <p className="text-xs text-gray-400 mt-1">{c.sub}</p>}
          </div>
        ))}
      </div>
      {!data.unlimited_quota && (
        <div className="mt-4 bg-white rounded-xl p-4 shadow-sm border border-gray-100">
          <div className="flex justify-between text-sm mb-2">
            <span className="text-gray-500">额度使用进度</span>
            <span className="font-medium text-gray-700">{usedPercent}%</span>
          </div>
          <div className="w-full bg-gray-100 rounded-full h-3">
            <div
              className={`h-3 rounded-full transition-all duration-200 ${barColor}`}
              style={{ width: `${Math.min(Number(usedPercent), 100)}%` }}
            />
          </div>
        </div>
      )}
    </div>
  )
}
