import { useState, useEffect } from 'react'
import dayjs from 'dayjs'
import type { SyncLog } from '../types'
import { fetchCronStatus, toggleCron, triggerSync, fetchSyncLogs } from '../api'

interface Props {
  logs: SyncLog[]
  loading: boolean
  onSyncComplete?: () => void
}

export default function SyncLogModal({ onSyncComplete }: Props) {
  const [isOpen, setIsOpen] = useState(false)
  const [cronEnabled, setCronEnabled] = useState<boolean | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [syncResult, setSyncResult] = useState<{ success: boolean; message: string } | null>(null)
  const [logs, setLogs] = useState<SyncLog[]>([])
  const [logsLoading, setLogsLoading] = useState(false)

  // 打开弹窗时获取最新数据
  useEffect(() => {
    if (isOpen) {
      setLogsLoading(true)
      setCronEnabled(null)
      Promise.all([
        fetchCronStatus().then(res => setCronEnabled(res.enabled)).catch(() => setCronEnabled(false)),
        fetchSyncLogs().then(res => {
          if (res.success) {
            setLogs(res.data)
            if (onSyncComplete) {
              onSyncComplete()
            }
          }
        }).catch(console.error),
      ]).finally(() => setLogsLoading(false))
    }
  }, [isOpen])

  // 切换 cron 状态
  const handleToggleCron = async () => {
    const newStatus = !cronEnabled
    try {
      await toggleCron(newStatus)
      setCronEnabled(newStatus)
    } catch (e) {
      alert('操作失败：' + (e instanceof Error ? e.message : String(e)))
    }
  }

  // 手动同步
  const handleSync = async () => {
    setSyncing(true)
    setSyncResult(null)
    try {
      const res = await triggerSync()
      if (res.success) {
        setSyncResult({ success: true, message: `同步成功，数据库总计 ${res.total.toLocaleString()} 条记录` })
        // 刷新同步日志
        const logsRes = await fetchSyncLogs()
        if (logsRes.success) {
          setLogs(logsRes.data)
          if (onSyncComplete) {
            onSyncComplete()
          }
        }
      } else {
        setSyncResult({ success: false, message: '同步失败' })
      }
    } catch (e) {
      setSyncResult({ success: false, message: '同步失败：' + (e instanceof Error ? e.message : String(e)) })
    } finally {
      setSyncing(false)
    }
  }

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="text-xs text-gray-500 hover:text-indigo-600 transition-colors"
      >
        同步日志
      </button>
    )
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
        onClick={() => setIsOpen(false)}
      >
        {/* Modal */}
        <div
          className="bg-white rounded-xl shadow-xl max-w-4xl w-full max-h-[80vh] overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
            <h2 className="text-lg font-semibold text-gray-900">同步日志</h2>
            <button
              onClick={() => setIsOpen(false)}
              className="p-2 rounded-lg hover:bg-gray-100 transition-colors"
            >
              <svg className="w-5 h-5 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Control Panel */}
          <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
            <div className="flex items-center gap-4">
              {/* Cron Toggle */}
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-600">定时同步：</span>
                {cronEnabled === null ? (
                  <span className="text-xs text-gray-400">加载中...</span>
                ) : (
                  <button
                    onClick={handleToggleCron}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      cronEnabled ? 'bg-indigo-600' : 'bg-gray-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        cronEnabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                )}
                <span className={`text-xs ${cronEnabled ? 'text-green-600' : 'text-gray-400'}`}>
                  {cronEnabled ? '已启用' : '已禁用'}
                </span>
              </div>
            </div>

            {/* Manual Sync Button */}
            <button
              onClick={handleSync}
              disabled={syncing}
              className="px-4 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50 flex items-center gap-2"
            >
              {syncing ? (
                <>
                  <svg className="animate-spin-fast h-4 w-4" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  同步中...
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                  手动同步
                </>
              )}
            </button>
          </div>

          {/* Sync Result Message */}
          {syncResult && (
            <div className={`px-6 py-3 text-sm ${syncResult.success ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
              {syncResult.message}
            </div>
          )}

          {/* Content */}
          <div className="overflow-y-auto max-h-[60vh]">
            {logsLoading ? (
              <div className="p-6 text-center text-gray-400">加载中...</div>
            ) : logs.length === 0 ? (
              <div className="p-6 text-center text-gray-400">暂无同步记录</div>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-gray-50 sticky top-0">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium text-gray-600">同步时间</th>
                    <th className="px-4 py-3 text-center font-medium text-gray-600">状态</th>
                    <th className="px-4 py-3 text-right font-medium text-gray-600">获取</th>
                    <th className="px-4 py-3 text-right font-medium text-gray-600">新增</th>
                    <th className="px-4 py-3 text-right font-medium text-gray-600">总计</th>
                    <th className="px-4 py-3 text-center font-medium text-gray-600">Usage</th>
                    <th className="px-4 py-3 text-left font-medium text-gray-600">错误信息</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id} className="border-t border-gray-100 hover:bg-gray-50">
                      <td className="px-4 py-3 text-gray-900">
                        {dayjs.unix(log.synced_at).format('YYYY-MM-DD HH:mm:ss')}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {log.success ? (
                          <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-green-100 text-green-700">
                            成功
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-red-100 text-red-700">
                            失败
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-gray-600">{log.logs_fetched.toLocaleString()}</td>
                      <td className="px-4 py-3 text-right text-gray-600">
                        {log.success && log.logs_new > 0 ? (
                          <span className="text-indigo-600 font-medium">+{log.logs_new.toLocaleString()}</span>
                        ) : (
                          <span className="text-gray-400">{log.logs_new.toLocaleString()}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-gray-600">{log.logs_total.toLocaleString()}</td>
                      <td className="px-4 py-3 text-center">
                        {log.usage_updated ? (
                          <svg className="w-4 h-4 mx-auto text-green-500" fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                          </svg>
                        ) : (
                          <span className="text-gray-300">-</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-left text-red-600 max-w-xs truncate" title={log.error_message}>
                        {log.error_message || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-gray-200 bg-gray-50 text-xs text-gray-500">
            显示最近 {logs.length} 条同步记录 · 定时同步每 10 分钟执行一次
          </div>
        </div>
      </div>
    </>
  )
}
