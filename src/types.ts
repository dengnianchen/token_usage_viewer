export interface UsageOverview {
  name: string
  total_granted: number
  total_used: number
  total_available: number
  unlimited_quota: boolean
}

export interface UsageResponse {
  code: boolean
  data: UsageOverview
  message: string
}

export interface LogEntry {
  id: number
  user_id: number
  created_at: number
  type: number
  content: string
  username: string
  token_name: string
  model_name: string
  quota: number
  prompt_tokens: number
  completion_tokens: number
  use_time: number
  is_stream: boolean
  channel: number
  channel_name: string
  token_id: number
  group: string
  ip: string
  request_id: string
  other: string
}

export interface LogResponse {
  data: LogEntry[]
  message: string
  success: boolean
}

export interface OtherInfo {
  billing_mode?: string
  billing_source?: string
  cache_tokens?: number
  cache_ratio?: number
  group_ratio?: number
  model_ratio?: number
  frt?: number
  request_path?: string
  matched_tier?: string
}

export interface ModelStat {
  model: string
  totalTokens: number
  promptTokens: number
  completionTokens: number
  quota: number
  count: number
  avgUseTime: number
}

export interface DailyUsage {
  date: string
  promptTokens: number
  completionTokens: number
  totalTokens: number
  quota: number
  count: number
}

export interface HourlyUsage {
  hour: string
  promptTokens: number
  completionTokens: number
  totalTokens: number
  quota: number
  count: number
}

export interface DailyUsageByModel {
  date: string
  [model: string]: string | number
}

export interface HourlyUsageByModel {
  hour: string
  [model: string]: string | number
}

export interface SyncLog {
  id: number
  synced_at: number
  logs_fetched: number
  logs_new: number
  logs_total: number
  usage_updated: number
  success: boolean
  error_message: string
}
