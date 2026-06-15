import { useState, useEffect, useMemo, useCallback } from 'react'
import dayjs from 'dayjs'
import { fetchUsageOverview, fetchTokenLogs, fetchSyncLogs } from './api'
import type { UsageOverview, LogEntry, ModelStat, DailyUsageByModel, HourlyUsageByModel, SyncLog } from './types'
import UsageOverviewCards from './components/UsageOverviewCards'
import TrendChart from './components/TrendChart'
import ModelStats from './components/ModelStats'
import LogTable from './components/LogTable'
import SyncLogModal from './components/SyncLogModal'

type TimeRange = '24h' | '48h' | '7d' | '30d' | 'all'

const TIME_RANGES: { key: TimeRange; label: string }[] = [
  { key: '24h', label: '最近 24 小时' },
  { key: '48h', label: '最近 48 小时' },
  { key: '7d', label: '最近 7 天' },
  { key: '30d', label: '最近 30 天' },
  { key: 'all', label: '全部' },
]

function aggregateByModel(logs: LogEntry[]): ModelStat[] {
  const map = new Map<string, ModelStat>()
  for (const log of logs) {
    const existing = map.get(log.model_name)
    if (existing) {
      existing.totalTokens += log.prompt_tokens + log.completion_tokens
      existing.promptTokens += log.prompt_tokens
      existing.completionTokens += log.completion_tokens
      existing.quota += log.quota
      existing.count += 1
      existing.avgUseTime = ((existing.avgUseTime * (existing.count - 1)) + log.use_time) / existing.count
    } else {
      map.set(log.model_name, {
        model: log.model_name,
        totalTokens: log.prompt_tokens + log.completion_tokens,
        promptTokens: log.prompt_tokens,
        completionTokens: log.completion_tokens,
        quota: log.quota,
        count: 1,
        avgUseTime: log.use_time,
      })
    }
  }
  return [...map.values()].sort((a, b) => b.quota - a.quota)
}

function aggregateByDayByModel(logs: LogEntry[]): { data: DailyUsageByModel[]; models: string[] } {
  const modelQuota = new Map<string, number>()
  const dateMap = new Map<string, Map<string, number>>()

  for (const log of logs) {
    const date = dayjs.unix(log.created_at).format('MM-DD')
    const model = log.model_name

    // 累计每个模型的总 quota
    modelQuota.set(model, (modelQuota.get(model) || 0) + log.quota)

    if (!dateMap.has(date)) {
      dateMap.set(date, new Map())
    }
    const modelMap = dateMap.get(date)!
    modelMap.set(model, (modelMap.get(model) || 0) + log.quota)
  }

  // 按 quota 降序排列模型
  const models = [...modelQuota.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([model]) => model)

  const data: DailyUsageByModel[] = []

  for (const [date, modelMap] of [...dateMap.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const item: DailyUsageByModel = { date }
    for (const model of models) {
      item[model] = modelMap.get(model) || 0
    }
    data.push(item)
  }

  return { data, models }
}

function aggregateByHourByModel(logs: LogEntry[], hours: number = 24): { data: HourlyUsageByModel[]; models: string[] } {
  const now = dayjs()
  const startTime = now.subtract(hours, 'hour')
  const modelQuota = new Map<string, number>()
  const hourMap = new Map<string, Map<string, number>>()

  // 初始化所有小时
  for (let i = 0; i < hours; i++) {
    const hourTime = startTime.add(i, 'hour')
    const hour = hourTime.format('MM-DD HH:00')
    hourMap.set(hour, new Map())
  }

  // 聚合日志数据
  for (const log of logs) {
    const logTime = dayjs.unix(log.created_at)
    if (logTime.isBefore(startTime)) continue
    const hour = logTime.format('MM-DD HH:00')
    const model = log.model_name

    // 累计每个模型的总 quota
    modelQuota.set(model, (modelQuota.get(model) || 0) + log.quota)

    if (!hourMap.has(hour)) {
      hourMap.set(hour, new Map())
    }
    const modelMap = hourMap.get(hour)!
    modelMap.set(model, (modelMap.get(model) || 0) + log.quota)
  }

  // 按 quota 降序排列模型
  const models = [...modelQuota.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([model]) => model)

  const data: HourlyUsageByModel[] = []

  for (const [hour, modelMap] of [...hourMap.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const item: HourlyUsageByModel = { hour }
    for (const model of models) {
      item[model] = modelMap.get(model) || 0
    }
    data.push(item)
  }

  return { data, models }
}

export default function App() {
  const [overview, setOverview] = useState<UsageOverview | null>(null)
  const [allLogs, setAllLogs] = useState<LogEntry[]>([])
  const [syncLogs, setSyncLogs] = useState<SyncLog[]>([])
  const [syncLogsLoading, setSyncLogsLoading] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [timeRange, setTimeRange] = useState<TimeRange>(() => {
    const saved = localStorage.getItem('timeRange')
    if (saved === '24h' || saved === '48h' || saved === '7d' || saved === '30d' || saved === 'all') {
      return saved
    }
    return 'all'
  })

  const loadData = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [usageRes, logRes, syncLogsRes] = await Promise.all([
        fetchUsageOverview(),
        fetchTokenLogs(),
        fetchSyncLogs(),
      ])
      if (!usageRes.code) {
        setError(usageRes.message || '获取概览数据失败')
        return
      }
      if (!logRes.success) {
        setError(logRes.message || '获取日志数据失败')
        return
      }
      setOverview(usageRes.data)
      setAllLogs(logRes.data)
      if (syncLogsRes.success) {
        setSyncLogs(syncLogsRes.data)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '请求失败')
    } finally {
      setLoading(false)
      setSyncLogsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()

    // 每 10 分钟自动刷新一次
    const interval = setInterval(loadData, 10 * 60 * 1000)
    return () => clearInterval(interval)
  }, [loadData])

  useEffect(() => {
    localStorage.setItem('timeRange', timeRange)
  }, [timeRange])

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

  const dailyUsageByModel = useMemo(() => aggregateByDayByModel(filteredLogs), [filteredLogs])
  const hourlyUsageByModel = useMemo(() => {
    const hours = timeRange === '24h' ? 24 : timeRange === '48h' ? 48 : 24
    return aggregateByHourByModel(filteredLogs, hours)
  }, [filteredLogs, timeRange])
  const modelStats = useMemo(() => aggregateByModel(filteredLogs), [filteredLogs])
  const isHourly = timeRange === '24h' || timeRange === '48h'

  const handleRefresh = () => {
    loadData()
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between">
          <h1 className="text-lg font-bold text-gray-900">Token Usage Viewer</h1>
          <div className="flex items-center gap-3">
            <div className="flex bg-gray-100 rounded-lg p-0.5">
              {TIME_RANGES.map(tr => (
                <button
                  key={tr.key}
                  onClick={() => setTimeRange(tr.key)}
                  className={`px-3 py-1.5 text-sm rounded-md transition-colors ${
                    timeRange === tr.key
                      ? 'bg-white text-indigo-700 shadow-sm font-medium'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {tr.label}
                </button>
              ))}
            </div>
            <button
              onClick={handleRefresh}
              disabled={loading}
              className="p-2 rounded-lg hover:bg-gray-100 text-gray-500 transition-colors disabled:opacity-40"
              title="刷新"
            >
              <svg className={`w-4 h-4 ${loading ? 'animate-spin-fast' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">
            {error}
          </div>
        )}

        <UsageOverviewCards data={overview} loading={loading} />

        <div className="space-y-6">
          <TrendChart
            data={isHourly ? hourlyUsageByModel.data : dailyUsageByModel.data}
            models={isHourly ? hourlyUsageByModel.models : dailyUsageByModel.models}
            isHourly={isHourly}
            loading={loading}
          />
          <ModelStats data={modelStats} loading={loading} />
        </div>

        <LogTable data={filteredLogs} loading={loading} />

        <footer className="text-center text-xs text-gray-400 py-4 flex items-center justify-center gap-4">
          <span>数据来自本地数据库 · 日志共 {allLogs.length} 条 · 当前筛选 {filteredLogs.length} 条</span>
          <SyncLogModal logs={syncLogs} loading={syncLogsLoading} />
        </footer>
      </main>
    </div>
  )
}
