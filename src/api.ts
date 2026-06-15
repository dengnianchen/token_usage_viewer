import type { UsageResponse, LogResponse, SyncLog, ModelStat, DailyUsageByModel, HourlyUsageByModel, LogEntry } from './types'

const API_BASE = '/api'

export async function fetchUsageOverview(): Promise<UsageResponse> {
  const res = await fetch(`${API_BASE}/usage/token/`)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

export async function fetchTokenLogs(): Promise<LogResponse> {
  const res = await fetch(`${API_BASE}/log/token`)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

export interface PaginatedLogsResponse {
  data: LogEntry[]
  pagination: {
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
  filters: {
    models: string[]
    groups: string[]
  }
  success: boolean
}

export async function fetchLogs(params: {
  page?: number
  pageSize?: number
  startTime?: number
  endTime?: number
  model?: string
  group?: string
  stream?: 'stream' | 'non-stream'
}): Promise<PaginatedLogsResponse> {
  const searchParams = new URLSearchParams()
  if (params.page) searchParams.set('page', String(params.page))
  if (params.pageSize) searchParams.set('pageSize', String(params.pageSize))
  if (params.startTime) searchParams.set('startTime', String(params.startTime))
  if (params.endTime) searchParams.set('endTime', String(params.endTime))
  if (params.model) searchParams.set('model', params.model)
  if (params.group) searchParams.set('group', params.group)
  if (params.stream) searchParams.set('stream', params.stream)

  const res = await fetch(`${API_BASE}/logs?${searchParams}`)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

export async function fetchSyncLogs(): Promise<{ data: SyncLog[]; success: boolean }> {
  const res = await fetch(`${API_BASE}/sync/logs`)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

export async function fetchCronStatus(): Promise<{ enabled: boolean; success: boolean }> {
  const res = await fetch(`${API_BASE}/sync/cron/status`)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

export async function toggleCron(enable: boolean): Promise<{ success: boolean; enabled: boolean }> {
  const res = await fetch(`${API_BASE}/sync/cron/toggle`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enable }),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

export async function triggerSync(): Promise<{ success: boolean; total: number }> {
  const res = await fetch(`${API_BASE}/sync/trigger`, { method: 'POST' })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

// Stats API
export async function fetchStatsByModel(params?: {
  startTime?: number
  endTime?: number
}): Promise<{ data: ModelStat[]; success: boolean }> {
  const searchParams = new URLSearchParams()
  if (params?.startTime) searchParams.set('startTime', String(params.startTime))
  if (params?.endTime) searchParams.set('endTime', String(params.endTime))

  const res = await fetch(`${API_BASE}/stats/by-model?${searchParams}`)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

export async function fetchStatsByDay(params?: {
  startTime?: number
  endTime?: number
}): Promise<{ data: DailyUsageByModel[]; models: string[]; success: boolean }> {
  const searchParams = new URLSearchParams()
  if (params?.startTime) searchParams.set('startTime', String(params.startTime))
  if (params?.endTime) searchParams.set('endTime', String(params.endTime))

  const res = await fetch(`${API_BASE}/stats/by-day?${searchParams}`)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

export async function fetchStatsByHour(params?: {
  startTime?: number
}): Promise<{ data: HourlyUsageByModel[]; models: string[]; success: boolean }> {
  const searchParams = new URLSearchParams()
  
  // Convert startTime to hours
  if (params?.startTime) {
    const now = Math.floor(Date.now() / 1000)
    const hours = Math.ceil((now - params.startTime) / 3600)
    searchParams.set('hours', String(Math.min(168, Math.max(1, hours))))
  }

  const res = await fetch(`${API_BASE}/stats/by-hour?${searchParams}`)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}
