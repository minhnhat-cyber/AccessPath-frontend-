import type { useOsmAccessibility } from '../hooks/useOsmAccessibility'

import { downloadOsm } from '../data/osmExport'

const labels: Record<string, string> = {
  covered: 'Covered walkway', surface: 'Surface', smoothness: 'Smoothness', width: 'Width (m unless specified)', lit: 'Lighting',
  sidewalk: 'Sidewalk on road', footway: 'Footway type', crossing: 'Crossing type', ramp: 'Ramp',
  step_count: 'Step count', 'traffic_signals:sound': 'Audible signal', foot: 'Pedestrian access',
  access: 'General access', bridge: 'Bridge', tunnel: 'Tunnel', layer: 'Relative level',
  highway: 'Path type', wheelchair: 'Wheelchair access', 'ramp:wheelchair': 'Wheelchair ramp',
  kerb: 'Kerb', 'kerb:height': 'Kerb height', incline: 'Incline', tactile_paving: 'Tactile paving',
}
const values: Record<string, string> = {
  yes: 'Yes', no: 'No', limited: 'Limited access', designated: 'Designated',
  steps: 'Stairs', lowered: 'Lowered', raised: 'Raised', flush: 'Flush', up: 'Uphill', down: 'Downhill',
}

export function OsmLayerControl({ layer }: { layer: ReturnType<typeof useOsmAccessibility> }) {
  return <div className="gm-osm-control">
    <button type="button" data-layer={layer.local ? 'local' : 'live'} className="btn gm-btn-subtle w-100" aria-pressed={layer.enabled}
      onClick={() => layer.setEnabled((value) => !value)}>
      {layer.local ? 'Campus paths (local)' : 'OSM accessibility'} · {layer.enabled ? 'On' : 'Off'}
    </button>
    {layer.enabled && <section className="gm-osm-panel shadow-sm" aria-label={layer.local ? 'Local campus paths' : 'OpenStreetMap accessibility information'}>
      {layer.local && <p className="mb-1">Saved campus map. Hiding this layer keeps navigation alerts on. Mapped features do not affect route ranking.</p>}
      {!layer.local && <>
      <label className="d-block mb-2">Dataset
        <select className="form-select form-select-sm" value={layer.layer}
          onChange={e => layer.setLayer(e.target.value === 'paths' ? 'paths' : 'access')}>
          <option value="access">Accessibility features</option>
          <option value="paths">Paths, crossings and sidewalks</option>
        </select>
      </label>
      {layer.layer === 'paths' && <p>Road lines with sidewalk tags show the road, not the exact sidewalk. Check access restrictions.</p>}
      {layer.current && layer.current.features.length > 0 && <button type="button" className="btn btn-sm btn-outline-primary mb-2"
        onClick={() => layer.current && downloadOsm(layer.current)}>Export GeoJSON ({layer.current.features.length})</button>}
      </>}
      <p className="mb-1" role="status">{layer.message}</p>
      {layer.retry && <button className="btn btn-secondary" onClick={layer.retry}>Retry</button>}
      <p className="mb-1">Purple markers and lines show approximate mapped features. Missing tags mean unknown.</p>
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors · ODbL</a>
      {layer.fetchedAt && <p className="mb-0">Retrieved: {new Date(layer.fetchedAt).toLocaleString()}</p>}
      {layer.features && layer.features.length > 0 && <label className="d-block mt-2">Inspect a mapped feature
        <select className="form-select form-select-sm mt-1" value={layer.selected?.id ?? ''}
          onChange={(event) => {
            const feature = layer.features?.find((item) => item.id === event.target.value)
            if (feature) layer.select(feature)
            else layer.clear()
          }}>
          <option value="">Choose a feature or click its marker</option>
          {layer.features.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.id}</option>)}
        </select>
      </label>}
    </section>}
  </div>
}

export function OsmFeatureDetails({ layer }: { layer: ReturnType<typeof useOsmAccessibility> }) {
  const feature = layer.selected
  if (!feature) return null
  return <section className="border rounded-3 p-3" aria-label="Mapped feature details" aria-live="polite">
    <strong>{feature.name}</strong>
    <dl className="small my-2">
      {Object.entries(labels).map(([key, label]) => {
        const tag = feature.tags[key]
        return <div key={key} className="d-flex justify-content-between gap-2">
          <dt className="fw-normal">{label}</dt>
          <dd className="mb-0">{tag ? values[tag] ?? tag : 'Unknown'}</dd>
        </div>
      })}
    </dl>
    {/^(node|way|relation)\/\d+$/.test(feature.id) && <a href={`https://www.openstreetmap.org/${feature.id}`} target="_blank" rel="noreferrer">View source feature</a>}
    <button type="button" className="btn btn-sm gm-btn-subtle ms-2" onClick={layer.clear}>Dismiss</button>
  </section>
}
