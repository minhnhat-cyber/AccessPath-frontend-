import { haversineMeters, pointToPolylineDistance } from './routeEvaluator.ts'
import type { LatLng, NeedsGroupId } from '../types/accesspath'
import type { OsmFeature } from '../hooks/useOsmAccessibility'

export type CampusAlert = { id: string; coords: LatLng; label: string; progress: number }

// Missing tags are unknown. Map features are never converted to community votes.
function caution(tags: OsmFeature['tags'], profile: NeedsGroupId) {
  if (tags.highway === 'steps') return 'stairs'
  if (profile === 'vision') {
    if (tags['traffic_signals:sound'] === 'no' || tags['crossing:signals:sound'] === 'no') return 'crossing without an audible signal'
    if (tags.tactile_paving === 'no') return 'missing tactile paving'
  }
  if (tags.kerb === 'raised') return 'a raised kerb'
  if (profile === 'wheelchair' && tags.highway) {
    if (tags.wheelchair === 'no') return 'a path marked inaccessible for wheelchairs'
    if (tags.wheelchair === 'limited') return 'limited wheelchair access'
  }
}

export function campusAlerts(features: OsmFeature[], route: LatLng[], profile: NeedsGroupId) {
  const alerts: CampusAlert[] = []
  for (const feature of features) {
    const label = caution(feature.tags, profile)
    if (!label) continue
    const points = feature.geometry?.length ? feature.geometry : [feature.coords]
    // Include projections onto long mapped segments as well as their endpoints.
    const candidates = points.length > 1
      ? [...points, ...route.map(p => pointToPolylineDistance(p, points).nearest)] : points
    let first: CampusAlert | undefined
    for (const coords of candidates) {
      const { distance, progress } = pointToPolylineDistance(coords, route)
      if (distance <= 10 && (!first || progress < first.progress)) first = { id: feature.id, label, coords, progress }
    }
    if (first && !alerts.some(a => a.id === feature.id ||
      (a.label === label && haversineMeters(a.coords, first!.coords) < 6))) alerts.push(first)
  }
  return alerts.sort((a,b) => a.progress - b.progress)
}
