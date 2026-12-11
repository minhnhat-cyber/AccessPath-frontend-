import { useEffect, useEffectEvent, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type { Obstacle } from '../types/accesspath'

type SyncStatus = 'local' | 'connected' | 'pending'

export function mergeRemote(local: Obstacle[], remote: Obstacle[]) {
  const records = new Map(local.map((obstacle) => [obstacle.id, obstacle]))
  let changed = false
  for (const obstacle of remote) {
    const current = records.get(obstacle.id)
    if (!current) {
      records.set(obstacle.id, obstacle)
      changed = true
      continue
    }
    const serverIds = new Set(obstacle.reports.map(({ id }) => id))
    const pending = current.reports.filter(({ id }) => !serverIds.has(id))
    if (Date.parse(current.updatedAt) > Date.parse(obstacle.updatedAt) && !pending.length) continue
    if (!pending.length && JSON.stringify(current) === JSON.stringify(obstacle)) continue
    records.set(obstacle.id, {
      ...obstacle,
      ...(pending.length && current.reopenFrom ? { reopenFrom: current.reopenFrom } : {}),
      reports: [...pending, ...obstacle.reports],
    })
    changed = true
  }
  return changed ? [...records.values()] : local
}

export function useObstacleDatabase(
  obstacles: Obstacle[],
  setObstacles: Dispatch<SetStateAction<Obstacle[]>>,
  accountId: string | undefined,
  isLegacyReporter: (id: string) => boolean,
) {
  const [status, setStatus] = useState<SyncStatus>('local')
  const localRecords = useEffectEvent(() => obstacles)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let busy = false
    const sync = async () => {
      if (busy || signal.aborted) return
      busy = true
      try {
        const response = await fetch('/api/obstacles', { signal, cache: 'no-store' })
        if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
          if (!signal.aborted) setStatus('local')
          return
        }
        const { obstacles: remote } = await response.json() as { obstacles: Obstacle[] }
        if (signal.aborted) return
        const byId = new Map(remote.map((obstacle) => [obstacle.id, obstacle]))
        const pending = accountId ? localRecords().flatMap((obstacle) => {
          const serverIds = new Set(byId.get(obstacle.id)?.reports.map(({ id }) => id))
          const reports = obstacle.reports
            .filter(({ id, reporterId }) => !serverIds.has(id) && (reporterId === accountId || isLegacyReporter(reporterId)))
            .map((report) => ({ ...report, reporterId: accountId }))
          return reports.length ? [{ ...obstacle, reports }] : []
        }) : []
        setObstacles((current) => mergeRemote(current, remote))
        let incomplete = false
        for (const obstacle of pending) {
          try {
            const result = await fetch('/api/obstacles', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(obstacle),
              signal,
            })
            if (!result.ok) {
              incomplete = true
              continue
            }
            const { obstacle: saved } = await result.json() as { obstacle: Obstacle }
            if (!signal.aborted) setObstacles((current) => mergeRemote(current, [saved]))
          } catch {
            incomplete = true
            if (signal.aborted) return
          }
        }
        if (!signal.aborted) setStatus(incomplete ? 'pending' : 'connected')
      } catch {
        if (!signal.aborted) setStatus('local')
      } finally {
        busy = false
      }
    }
    void sync()
    const timer = window.setInterval(() => { void sync() }, 5000)
    window.addEventListener('online', sync)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      window.removeEventListener('online', sync)
    }
  }, [setObstacles, accountId, isLegacyReporter])

  return status
}
