import { haversineMeters, pointToPolylineDistance } from './routeEvaluator.ts'
import type { OsmFeature } from '../hooks/useOsmAccessibility'
import type { LatLng, NeedsGroupId } from '../types/accesspath'

function describe(feature: OsmFeature, profile: NeedsGroupId) {
  const { tags: t, metrics: m } = feature
  if (m?.floodRisk === 3) return 'Historical flood risk (not live)'
  if (profile === 'vision') {
    if (t['traffic_signals:sound'] === 'no') return 'No audible signal'
    if (t.tactile_paving === 'no') return 'No tactile paving'
  }
  if (t.highway === 'steps' || (m?.steps ?? 0) > 0) return (feature.possibleWheelchairBlock || t['ramp:wheelchair'] === 'no') && profile === 'wheelchair'
    ? 'Stairs without wheelchair ramp' : 'Stairs'
  if (t.kerb === 'raised') return 'Raised kerb'
  if (profile === 'vision') return t.highway === 'crossing' || t.footway === 'crossing' ? 'Crossing' : undefined
  if (profile === 'wheelchair' && t.wheelchair === 'no') return 'Wheelchair access marked no'
  if (profile === 'wheelchair' && t.wheelchair === 'limited') return 'Limited wheelchair access'
  if (m?.widthM != null && m.widthM > 0 && m.widthM < 0.9) return 'Narrow path (' + m.widthM + ' m)'
  if (m?.slopePercent != null && Math.abs(m.slopePercent) >= 5) return 'Slope ' + Math.abs(m.slopePercent) + '%'
  if (/^-?\d+(\.\d+)?%$/.test(t.incline) && Math.abs(parseFloat(t.incline)) >= 5)
    return 'Slope ' + Math.abs(parseFloat(t.incline)) + '%'
  if (!['path', 'footway', 'pedestrian'].includes(t.highway)) return
  if (/^\d+(\.\d+)?( m)?$/.test(t.width) && parseFloat(t.width) > 0 && parseFloat(t.width) < 0.9)
    return 'Narrow path (' + parseFloat(t.width) + ' m)'
  if (['bad', 'very_bad', 'horrible', 'very_horrible', 'impassable'].includes(t.smoothness)) return 'Rough path'
  if (['sand', 'gravel', 'mud'].includes(t.surface)) return 'Surface: ' + t.surface
}

// Proximity is not evidence of a blockage. Keep hints separate from obstacle scores.
export function routeHints(route: LatLng[], profile: NeedsGroupId, features: OsmFeature[]) {
  if (route.length < 2) return []
  const seen = new Set<string>()
  const hints: (OsmFeature & { progress: number })[] = []
  for (const f of features) {
    const name = describe(f, profile)
    if (!name || seen.has(f.id) || f.id.startsWith('relation/') || f.tags.area === 'yes'
      || (f.tags.layer && f.tags.layer !== '0') || f.tags.bridge === 'yes' || f.tags.tunnel === 'yes') continue
    seen.add(f.id)
    // Sample real vertices only. Never project a building or a road centre onto a walkway.
    if ((f.geometry || f.id.startsWith('way/')) && (!f.geometry || !['steps', 'footway', 'pedestrian', 'path'].includes(f.tags.highway))) continue
    const points = f.geometry ?? [f.coords]
    let best: typeof hints[number] | undefined
    for (let i = 0; i < points.length; i += Math.ceil(points.length / 12)) {
      const coords = points[i]
      const { distance, progress } = pointToPolylineDistance(coords, route)
      if (distance <= 8 && (!best || progress < best.progress)) best = { id: f.id, name, coords, progress, tags: f.tags, source: f.source }
    }
    if (best) hints.push(best)
  }
  // A generic crossing must not hide a nearby, more specific warning.
  const warnings = hints.filter(h => h.name !== 'Crossing')
  return hints.filter(h => h.name !== 'Crossing' || !warnings.some(w => haversineMeters(w.coords, h.coords) < 12))
    .sort((a, b) => a.progress - b.progress)
}

export function visibleHints(hints: ReturnType<typeof routeHints>, progress = 0) {
  const result: (OsmFeature & { markerNumber: number; progress: number })[] = []
  for (const hint of hints) {
    if (hint.progress < progress - 8 || result.some(other => haversineMeters(other.coords, hint.coords) < 12)) continue
    result.push({ ...hint, markerNumber: result.length + 1 })
    if (result.length === 3) break
  }
  return result
}
