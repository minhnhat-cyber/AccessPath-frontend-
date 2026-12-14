import { useEffect, useState } from 'react'
import type { CampusId, LatLng, NeedsGroupId, Passage } from '../types/accesspath'

export function usePassages(campus: CampusId) {
  const [data, setData] = useState<{ campus: CampusId; rows?: Passage[]; notice: string }>()
  const [generation, refresh] = useState(0)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch('/api/passages?campus=' + campus, { cache: 'no-store', signal: controller.signal })
        if (!response.ok) throw new Error()
        const result = await response.json()
        if (!Array.isArray(result.passages)) throw new Error()
        if (!controller.signal.aborted) setData({ campus, rows: result.passages,
          notice: result.truncated ? 'Only the latest 500 passage reports are included.' : '' })
      } catch {
        if (!controller.signal.aborted) setData({ campus, notice: 'Passage data unavailable. Ranking without coverage.' })
      }
    }
    void load()
    const timer = window.setInterval(() => { setNow(Date.now()); void load() }, 60000)
    return () => { controller.abort(); window.clearInterval(timer) }
  }, [campus, generation])

  async function submit(start: LatLng, end: LatLng, group: NeedsGroupId) {
    const response = await fetch('/api/passages', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ campus, start, end, group }),
    })
    const result = await response.json()
    if (!response.ok || !result.passage) throw new Error(result.error || 'Unable to save section.')
    setNow(Date.now())
    refresh(n => n + 1)
  }
  return { passages: data?.campus === campus ? data.rows : undefined,
    notice: data?.campus === campus ? data.notice : 'Checking passage coverage…', now, submit }
}
