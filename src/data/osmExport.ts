import type { OsmResult } from '../hooks/useOsmAccessibility'

export function osmGeoJson(result: OsmResult) {
  const position = ([lat, lon]: number[]) => [lon, lat]
  return {
    type: 'FeatureCollection',
    attribution: '© OpenStreetMap contributors, ODbL · https://www.openstreetmap.org/copyright',
    campus: result.campus, layer: result.layer, truncated: result.truncated,
    fetchedAt: result.fetchedAt, dataTimestamp: result.dataTimestamp,
    features: result.features.map(({ id, name, tags, geometry, coords, metrics, trialPoints, possibleWheelchairBlock }) => ({
      type: 'Feature', id,
      properties: { ...tags, name, ...metrics, verified: false, possibleWheelchairBlock,
        trialWheelchair: trialPoints?.wheelchair, trialVision: trialPoints?.vision, trialMobility: trialPoints?.mobility,
        osm_url: 'https://www.openstreetmap.org/' + id,
        representative_point: !geometry && !id.startsWith('node/') },
      geometry: geometry
        ? { type: 'LineString', coordinates: geometry.map(position) }
        : { type: 'Point', coordinates: position(coords) },
    })),
  }
}

export function downloadOsm(result: OsmResult) {
  const blob = new Blob([JSON.stringify(osmGeoJson(result))], { type: 'application/geo+json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `AU-${result.campus}-${result.layer}-${result.fetchedAt.slice(0, 10)}.geojson`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
