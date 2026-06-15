import { useState, useMemo } from 'react'
import dayjs from 'dayjs'
import type { LogEntry } from '../types'

interface Props {
  data: LogEntry[]
  loading: boolean
}

const PAGE_SIZE = 20
const QUOTA_PER_DOLLAR = 500_000

function formatNumber(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(2) + 'M'
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K'
  return n.toLocaleString()
}

function formatDollar(quota: number): string {
  const dollars = quota / QUOTA_PER_DOLLAR
  return '$' + dollars.toFixed(4)
}

function getCacheTokens(other: string): number {
  try {
    const parsed = JSON.parse(other)
    return parsed?.cache_tokens || 0
  } catch {
    return 0
  }
}

export default function LogTable({ data, loading }: Props) {
  const [page, setPage] = useState(0)
  const [modelFilter, setModelFilter] = useState('')
  const [groupFilter, setGroupFilter] = useState('')
  const [streamFilter, setStreamFilter] = useState<'all' | 'stream' | 'non-stream'>('all')

  const models = useMemo(() => [...new Set(data.map(d => d.model_name))].sort(), [data])
  const groups = useMemo(() => [...new Set(data.map(d => d.group))].sort(), [data])

  const filtered = useMemo(() => {
    return data.filter(d => {
      if (modelFilter && d.model_name !== modelFilter) return false
      if (groupFilter && d.group !== groupFilter) return false
      if (streamFilter === 'stream' && !d.is_stream) return false
      if (streamFilter === 'non-stream' && d.is_stream) return false
      return true
    })
  }, [data, modelFilter, groupFilter, streamFilter])

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE)
  const pageData = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)

  const handleFilterChange = (setter: (v: string) => void) => (e: React.ChangeEvent<HTMLSelectElement>) => {
    setter(e.target.value)
    setPage(0)
  }

  return (
    <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h3 className="text-base font-semibold text-gray-800">请求日志</h3>
        <div className="flex flex-wrap gap-2 text-sm">
          <select
            value={modelFilter}
            onChange={handleFilterChange(setModelFilter)}
            className="border border-gray-200 rounded-lg px-3 py-1.5 text-gray-700 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300"
          >
            <option value="">全部模型</option>
            {models.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
          <select
            value={groupFilter}
            onChange={handleFilterChange(setGroupFilter)}
            className="border border-gray-200 rounded-lg px-3 py-1.5 text-gray-700 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300"
          >
            <option value="">全部分组</option>
            {groups.map(g => <option key={g} value={g}>{g}</option>)}
          </select>
          <select
            value={streamFilter}
            onChange={(e) => { setStreamFilter(e.target.value as 'all' | 'stream' | 'non-stream'); setPage(0) }}
            className="border border-gray-200 rounded-lg px-3 py-1.5 text-gray-700 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300"
          >
            <option value="all">全部类型</option>
            <option value="stream">流式</option>
            <option value="non-stream">非流式</option>
          </select>
          <span className="text-gray-400 self-center ml-2">
            共 {filtered.length} 条
          </span>
        </div>
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-10 bg-gray-100 rounded animate-pulse-fast" />
          ))}
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="text-left py-2.5 px-3 text-gray-500 font-medium">时间</th>
                  <th className="text-left py-2.5 px-3 text-gray-500 font-medium">模型</th>
                  <th className="text-left py-2.5 px-3 text-gray-500 font-medium">分组</th>
                  <th className="text-right py-2.5 px-3 text-gray-500 font-medium">输入</th>
                  <th className="text-right py-2.5 px-3 text-gray-500 font-medium">输出</th>
                  <th className="text-right py-2.5 px-3 text-gray-500 font-medium">缓存</th>
                  <th className="text-right py-2.5 px-3 text-gray-500 font-medium">花费</th>
                  <th className="text-right py-2.5 px-3 text-gray-500 font-medium">耗时</th>
                  <th className="text-center py-2.5 px-3 text-gray-500 font-medium">类型</th>
                  <th className="text-left py-2.5 px-3 text-gray-500 font-medium">IP</th>
                </tr>
              </thead>
              <tbody>
                {pageData.map(row => (
                  <tr key={row.request_id} className="border-b border-gray-50 hover:bg-gray-50 transition-colors">
                    <td className="py-2.5 px-3 text-gray-600 whitespace-nowrap">
                      {dayjs.unix(row.created_at).format('MM-DD HH:mm:ss')}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-indigo-50 text-indigo-700">
                        {row.model_name}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-gray-600 text-xs">{row.group}</td>
                    <td className="text-right py-2.5 px-3 text-gray-700">{formatNumber(row.prompt_tokens)}</td>
                    <td className="text-right py-2.5 px-3 text-gray-700">{formatNumber(row.completion_tokens)}</td>
                    <td className="text-right py-2.5 px-3 text-gray-700">{formatNumber(getCacheTokens(row.other))}</td>
                    <td className="text-right py-2.5 px-3 font-medium text-gray-900">{formatDollar(row.quota)}</td>
                    <td className="text-right py-2.5 px-3 text-gray-700">{row.use_time}s</td>
                    <td className="text-center py-2.5 px-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${row.is_stream ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                        {row.is_stream ? '流式' : '同步'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-gray-500 text-xs font-mono">{row.ip}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between mt-4 pt-3 border-t border-gray-100">
              <button
                onClick={() => setPage(p => Math.max(0, p - 1))}
                disabled={page === 0}
                className="px-3 py-1.5 text-sm rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                上一页
              </button>
              <span className="text-sm text-gray-500">
                {page + 1} / {totalPages}
              </span>
              <button
                onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
                disabled={page >= totalPages - 1}
                className="px-3 py-1.5 text-sm rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                下一页
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
