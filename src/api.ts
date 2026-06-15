import type { UsageResponse, LogResponse, SyncLog } from './types'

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
