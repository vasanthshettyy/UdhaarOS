import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { db } from '@/db/dexie'
import { resolveConflictLocal, runSync } from '@/sync/syncEngine'

export default function SyncOutbox() {
  const queue = useLiveQuery(() => db.syncQueue.orderBy('createdAt').reverse().toArray(), [], [])
  const auditLogs = useLiveQuery(() => db.auditLogs.orderBy('timestamp').reverse().limit(30).toArray(), [], [])
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(false)

  const pendingOrConflict = queue.filter((item) => item.status !== 'synced')
  const conflictCount = pendingOrConflict.filter((i) => i.status === 'conflict').length

  const handleSyncNow = async () => {
    setSyncing(true)
    setStatusMessage(null)
    try {
      const summary = await runSync()
      if (summary.skippedReason) {
        setStatusMessage(`Sync skipped (${summary.skippedReason}).`)
      } else {
        setStatusMessage(
          `Applied ${summary.applied}, duplicates ${summary.duplicates}, conflicts ${summary.conflicts}.`,
        )
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Sync failed.')
    } finally {
      setSyncing(false)
    }
  }

  return (
    <section className="flex flex-col">
      <div className="bg-primary text-primary-foreground px-4 lg:px-8 pt-2 pb-10">
        <div className="max-w-5xl mx-auto flex items-end justify-between gap-4">
          <div className="space-y-0.5">
            <h1 className="text-[26px] lg:text-[30px] font-bold tracking-tight">History</h1>
            <p className="text-[13px] text-white/75">
              {pendingOrConflict.length} pending · {conflictCount} conflicts
            </p>
          </div>
          <Button
            onClick={handleSyncNow}
            disabled={syncing}
            size="sm"
            className="bg-white text-primary hover:bg-white/90"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Sync now'}</span>
          </Button>
        </div>
      </div>

      <div className="-mt-6 rounded-t-[32px] bg-card flex-1 px-4 lg:px-8 pt-6 pb-8">
        <div className="max-w-5xl mx-auto space-y-5">
          {statusMessage && (
            <div role="status" className="rounded-2xl bg-secondary px-4 py-2.5 text-[13px] text-foreground">
              {statusMessage}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3">
              <h2 className="text-[17px] font-semibold text-foreground">
                Pending &amp; conflicts ({pendingOrConflict.length})
              </h2>
              {pendingOrConflict.length === 0 ? (
                <Card className="p-8 text-center rounded-2xl border-border/60 text-[15px] text-muted-foreground">
                  All local changes are synced.
                </Card>
              ) : (
                <div className="divide-y divide-border/60">
                  {pendingOrConflict.map((item) => (
                    <div key={item.idempotencyKey} className="py-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`h-9 w-9 rounded-full flex items-center justify-center ${
                              item.status === 'conflict'
                                ? 'bg-danger-soft text-destructive'
                                : 'bg-secondary text-primary'
                            }`}
                          >
                            {item.status === 'conflict' ? (
                              <AlertCircle className="h-4 w-4" />
                            ) : (
                              <RefreshCw className="h-4 w-4" />
                            )}
                          </span>
                          <span className="text-[15px] font-medium text-foreground">
                            {item.mutationType.replace(/_/g, ' ').toLowerCase()}
                          </span>
                        </div>
                        <Badge variant={item.status === 'conflict' ? 'danger' : 'default'}>
                          {item.status}
                        </Badge>
                      </div>
                      {item.status === 'conflict' && item.conflictData && (
                        <div className="bg-danger-soft rounded-2xl p-3 space-y-2">
                          <p className="text-[13px] text-destructive">{item.conflictData.reason}</p>
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              onClick={() => void resolveConflictLocal(item, 'KEEP_LOCAL')}
                            >
                              Keep mine
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void resolveConflictLocal(item, 'KEEP_SERVER')}
                            >
                              Keep server
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <h2 className="text-[17px] font-semibold text-foreground">
                Audit log ({auditLogs.length})
              </h2>
              {auditLogs.length === 0 ? (
                <Card className="p-8 text-center rounded-2xl border-border/60 text-[15px] text-muted-foreground">
                  No audit events yet.
                </Card>
              ) : (
                <div className="divide-y divide-border/60">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="py-3 grid grid-cols-[36px_1fr_auto] items-center gap-3">
                      <span
                        className={`h-9 w-9 rounded-full flex items-center justify-center ${
                          log.action === 'CONFLICT_DETECTED'
                            ? 'bg-danger-soft text-destructive'
                            : log.action === 'CASH_PAYMENT'
                              ? 'bg-success-soft text-success'
                              : 'bg-secondary text-primary'
                        }`}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium text-foreground truncate">
                          {log.summary}
                        </p>
                        <p className="text-[12px] text-muted-foreground tabular-nums">
                          {new Date(log.timestamp).toLocaleString()}
                        </p>
                      </div>
                      <Badge variant={log.synced ? 'received' : 'default'}>
                        {log.synced ? 'Synced' : 'Local'}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
