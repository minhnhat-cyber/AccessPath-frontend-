import { useEffect, useState } from 'react'
import type { CampusId, LatLng } from '../types/accesspath'

export type OsmFeature = {
  id: string
  name: string
  coords: LatLng
  geometry?: LatLng[]
  tags: Record<string, string>
}
type OsmResult = { campus: CampusId; features: OsmFeature[]; truncated: boolean; fetchedAt: string; dataTimestamp: string | null }

export function useOsmAccessibility(campus: CampusId, local = false) {
  const [enabled, setEnabled] = useState(false)
  const [result, setResult] = useState<OsmResult>()
  const [failure, setFailure] = useState<CampusId>()
  const [selected, setSelected] = useState<{ campus: CampusId; feature: OsmFeature }>()
  const available = enabled || local
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!available) return
    const controller = new AbortController()
    void fetch(`/api/osm?campus=${campus}${local ? '&layer=local' : ''}`, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error()
      const data = await response.json() as OsmResult
      if (data.campus !== campus || !Array.isArray(data.features)) throw new Error()
      if (!controller.signal.aborted) { setResult(data); setFailure(undefined); setSelected(undefined) }
    }).catch(() => {
      if (!controller.signal.aborted) { setFailure(campus); setResult(undefined) }
    })
    return () => controller.abort()
  }, [campus, available, local, attempt])
  const current = available && result?.campus === campus ? result : undefined
  const features = current?.features
  return {
    enabled, setEnabled, features, local,
    retry: failure === campus ? () => retry(n => n + 1) : undefined,
    selected: enabled && selected?.campus === campus ? selected.feature : undefined,
    select: (feature: OsmFeature) => setSelected({ campus, feature }),
    clear: () => setSelected(undefined),
    message: !current ? failure === campus ? 'Map data is unavailable.' : 'Loading OpenStreetMap information…'
      : !features?.length ? 'No matching OSM information found near this campus. Accessibility remains unknown.'
      : `${features.length} mapped features near this campus.${current.truncated ? ' Results truncated.' : ''}`,
    fetchedAt: current?.fetchedAt,
  }
}
