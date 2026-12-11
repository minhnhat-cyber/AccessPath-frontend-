import type { useOsmAccessibility } from '../hooks/useOsmAccessibility'

const labels: Record<string, string> = {
  highway: 'Path type', wheelchair: 'Wheelchair access', 'ramp:wheelchair': 'Wheelchair ramp',
  kerb: 'Kerb', 'kerb:height': 'Kerb height', incline: 'Incline', tactile_paving: 'Tactile paving',
}
const values: Record<string, string> = {
  yes: 'Yes', no: 'No', limited: 'Limited access', designated: 'Designated for wheelchairs',
  steps: 'Stairs', lowered: 'Lowered', raised: 'Raised', flush: 'Flush', up: 'Uphill', down: 'Downhill',
}

export function OsmLayerControl({ layer }: { layer: ReturnType<typeof useOsmAccessibility> }) {
  return <div className="gm-osm-control">
    <button type="button" className="btn btn-light btn-sm shadow-sm d-inline-flex align-items-center gap-1" aria-pressed={layer.enabled}
      onClick={() => layer.setEnabled((value) => !value)}>
      OSM accessibility <span className="gm-exp-badge">Experimental</span>
    </button>
    {layer.enabled && <section className="gm-osm-panel shadow-sm" aria-label="OpenStreetMap accessibility information">
      <p className="mb-1"><span className="gm-exp-badge">Experimental</span> Tier-2 OpenStreetMap Overpass overlay</p>
      <p className="mb-1" role="status">{layer.message}</p>
      <p className="mb-1">Purple O markers and lines: mapped features. Marker locations are approximate. Missing tags mean unknown. These details do not affect route ranking.</p>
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
      {layer.selected && <div className="mt-2 border-top pt-2">
        <strong>{layer.selected.name}</strong>
        <dl className="mb-1">
          {Object.entries(labels).map(([key, label]) => <div key={key}>
            <dt className="d-inline fw-normal">{label}: </dt>
            <dd className="d-inline">{layer.selected?.tags[key] ? values[layer.selected.tags[key]] ?? layer.selected.tags[key] : 'Unknown'}</dd>
          </div>)}
        </dl>
        <a href={`https://www.openstreetmap.org/${layer.selected.id}`} target="_blank" rel="noreferrer">View source feature</a>
      </div>}
    </section>}
  </div>
}
