import { useState, useEffect, useCallback } from 'react'
import dayjs from 'dayjs'
import {
  fetchUsageOverview,
  fetchLogs,
  fetchSyncLogs,
  fetchStatsByModel,
  fetchStatsByDay,
  fetchStatsByHour,
} from './api'
import type { UsageOverview, ModelStat, DailyUsageByModel, HourlyUsageByModel, SyncLog, LogEntry } from './types'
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

function getTimeRangeParams(timeRange: TimeRange): { startTime?: number; endTime?: number } {
  if (timeRange === 'all') return {}

  const now = dayjs()
  switch (timeRange) {
    case '24h':
      return { startTime: now.subtract(24, 'hour').unix() }
    case '48h':
      return { startTime: now.subtract(48, 'hour').unix() }
    case '7d':
      return { startTime: now.subtract(7, 'day').startOf('day').unix() }
    case '30d':
      return { startTime: now.subtract(30, 'day').startOf('day').unix() }
    default:
      return {}
  }
}

export default function App() {
  const [overview, setOverview] = useState<UsageOverview | null>(null)
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [totalLogs, setTotalLogs] = useState(0)
  const [currentPage, setCurrentPage] = useState(1)
  const [filterModels, setFilterModels] = useState<string[]>([])
  const [filterGroups, setFilterGroups] = useState<string[]>([])
  const [selectedModel, setSelectedModel] = useState('')
  const [selectedGroup, setSelectedGroup] = useState('')
  const [selectedStream, setSelectedStream] = useState<'all' | 'stream' | 'non-stream'>('all')
  const [syncLogs, setSyncLogs] = useState<SyncLog[]>([])
  const [modelStats, setModelStats] = useState<ModelStat[]>([])
  const [dailyStats, setDailyStats] = useState<{ data: DailyUsageByModel[]; models: string[] }>({ data: [], models: [] })
  const [hourlyStats, setHourlyStats] = useState<{ data: HourlyUsageByModel[]; models: string[] }>({ data: [], models: [] })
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
      const params = getTimeRangeParams(timeRange)

      const [usageRes, logsRes, syncLogsRes, modelStatsRes, dailyStatsRes, hourlyStatsRes] = await Promise.all([
        fetchUsageOverview(),
        fetchLogs({
          page: currentPage,
          pageSize: 20,
          ...params,
          model: selectedModel || undefined,
          group: selectedGroup || undefined,
          stream: selectedStream === 'all' ? undefined : selectedStream,
        }),
        fetchSyncLogs(),
        fetchStatsByModel(params),
        fetchStatsByDay(params),
        fetchStatsByHour(params),
      ])

      if (!usageRes.code) {
        setError(usageRes.message || '获取概览数据失败')
        return
      }

      setOverview(usageRes.data)
      setLogs(logsRes.data)
      setTotalLogs(logsRes.pagination.total)
      setFilterModels(logsRes.filters.models)
      setFilterGroups(logsRes.filters.groups)
      if (syncLogsRes.success) {
        setSyncLogs(syncLogsRes.data)
      }
      if (modelStatsRes.success) {
        setModelStats(modelStatsRes.data)
      }
      if (dailyStatsRes.success) {
        setDailyStats({ data: dailyStatsRes.data, models: dailyStatsRes.models })
      }
      if (hourlyStatsRes.success) {
        setHourlyStats({ data: hourlyStatsRes.data, models: hourlyStatsRes.models })
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '请求失败')
    } finally {
      setLoading(false)
    }
  }, [timeRange, currentPage, selectedModel, selectedGroup, selectedStream])

  useEffect(() => {
    loadData()
  }, [loadData])

  // Auto-refresh at :10 past every 10 minutes (e.g. 10:00:10, 10:10:10, 10:20:10...)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>

    function scheduleNext() {
      const now = dayjs()
      const currentMinute = now.minute()
      // Round up to next 10-min boundary: 0→0, 1-10→10, 11-20→20, ...
      const nextTenMin = currentMinute === 0 ? 0 : Math.ceil(currentMinute / 10) * 10
      let next = now.minute(nextTenMin).second(10).millisecond(0)
      if (!next.isAfter(now)) {
        next = next.add(10, 'minute')
      }
      const delay = next.diff(now)
      timer = setTimeout(() => {
        loadData()
        scheduleNext()
      }, delay)
    }

    scheduleNext()
    return () => clearTimeout(timer)
  }, [loadData])

  useEffect(() => {
    localStorage.setItem('timeRange', timeRange)
    setCurrentPage(1) // Reset page when time range changes
  }, [timeRange])

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1)
  }, [selectedModel, selectedGroup, selectedStream])

  const isHourly = timeRange === '24h' || timeRange === '48h'
  const trendData = isHourly ? hourlyStats.data : dailyStats.data
  const trendModels = isHourly ? hourlyStats.models : dailyStats.models

  const handleRefresh = () => {
    loadData()
  }

  const handlePageChange = (page: number) => {
    setCurrentPage(page)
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
            data={trendData}
            models={trendModels}
            isHourly={isHourly}
            loading={loading}
          />
          <ModelStats data={modelStats} loading={loading} />
        </div>

        <LogTable
          data={logs}
          loading={loading}
          currentPage={currentPage}
          totalPages={Math.ceil(totalLogs / 20)}
          onPageChange={handlePageChange}
          models={filterModels}
          groups={filterGroups}
          selectedModel={selectedModel}
          selectedGroup={selectedGroup}
          selectedStream={selectedStream}
          onModelChange={setSelectedModel}
          onGroupChange={setSelectedGroup}
          onStreamChange={setSelectedStream}
          total={totalLogs}
        />

        <footer className="text-center text-xs text-gray-400 py-4 flex items-center justify-center gap-4">
          <span>数据来自本地数据库 · 日志共 {totalLogs} 条</span>
          <SyncLogModal logs={syncLogs} loading={false} onSyncComplete={handleRefresh} />
        </footer>
      </main>
    </div>
  )
}
