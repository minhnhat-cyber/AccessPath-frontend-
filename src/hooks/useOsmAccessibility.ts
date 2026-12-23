import { useEffect, useState } from 'react'
import type { CampusId, LatLng } from '../types/accesspath'

export type OsmFeature = {
  id: string
  name: string
  coords: LatLng
  geometry?: LatLng[]
  markerNumber?: number
  source?: string
  metrics?: Record<string, number | null>
  trialPoints?: Record<string, number | null>
  possibleWheelchairBlock?: boolean
  tags: Record<string, string>
}
export type OsmResult = { campus: CampusId; layer: 'access' | 'paths'; features: OsmFeature[]; truncated: boolean; fetchedAt: string; dataTimestamp: string | null }

export function computeThailandBbox(polyline?: LatLng[]): string | undefined {
  if (!polyline?.length) return undefined
  let south = Infinity, west = Infinity, north = -Infinity, east = -Infinity
  for (const [lat, lon] of polyline) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
    if (lat < south) south = lat
    if (lat > north) north = lat
    if (lon < west) west = lon
    if (lon > east) east = lon
  }
  if (!Number.isFinite(south)) return undefined
  const pad = 0.005
  south = Math.max(5, south - pad)
  north = Math.min(21, north + pad)
  west = Math.max(97, west - pad)
  east = Math.min(106, east + pad)
  if (south >= north || west >= east || north - south > 0.48 || east - west > 0.48) return undefined
  return `${south.toFixed(4)},${west.toFixed(4)},${north.toFixed(4)},${east.toFixed(4)}`
}

type FeedResult = OsmResult | { campus: CampusId; layer: 'local'; features: OsmFeature[]; truncated: boolean }
function useFeed(campus: CampusId, layer: FeedResult['layer'], enabled: boolean, bbox?: string) {
  const [result, setResult] = useState<FeedResult>()
  const key = campus + '/' + layer + (layer === 'local' && bbox ? '/' + bbox : '')
  const [failure, setFailure] = useState<string>()
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    const query = `/api/osm?campus=${campus}&layer=${layer}` + (layer === 'local' && bbox ? `&bbox=${encodeURIComponent(bbox)}` : '')
    void fetch(query, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error()
      const data = await response.json() as FeedResult
      data.layer ??= 'access'
      if (data.layer !== layer || data.campus !== campus) throw new Error()
      if (!controller.signal.aborted) { setResult(data); setFailure(undefined) }
    }).catch(() => {
      if (!controller.signal.aborted) { setFailure(key); setResult(undefined) }
    })
    return () => controller.abort()
  }, [campus, enabled, layer, key, bbox])
  return { current: enabled && result?.campus === campus ? result : undefined, failed: failure === key }
}

export function useOsmAccessibility(campus: CampusId, auto = false, routeBbox?: string) {
  const [enabled, setEnabled] = useState(false)
  const [layer, setLayer] = useState<OsmResult['layer']>('access')
  const [selected, setSelected] = useState<{ campus: CampusId; feature: OsmFeature }>()
  const access = useFeed(campus, 'access', auto || (enabled && layer === 'access'))
  const paths = useFeed(campus, 'paths', auto || (enabled && layer === 'paths'))
  const local = useFeed(campus, 'local', auto, routeBbox)
  const feed = layer === 'access' ? access : paths
  const current = enabled && feed.current?.layer !== 'local' ? feed.current : undefined
  const features = current?.features
  return {
    enabled, setEnabled, features, layer, setLayer, current,
    access: access.current?.features, paths: paths.current?.features, local: local.current?.features,
    selected: selected?.campus === campus && features?.includes(selected.feature) ? selected.feature : undefined,
    select: (feature: OsmFeature) => setSelected({ campus, feature }),
    clear: () => setSelected(undefined),
    message: !current ? feed.failed ? 'OpenStreetMap data is unavailable. Turn the layer off and on to retry.' : 'Loading OpenStreetMap information…'
      : !features?.length ? 'No matching OSM information found near this campus. Accessibility remains unknown.'
      : `${features.length} mapped features near this campus.${current.truncated ? ' Showing the first 300 results.' : ''}`,
    fetchedAt: current?.fetchedAt,
  }
}
