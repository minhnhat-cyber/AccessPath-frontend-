import { test } from 'node:test'
import assert from 'node:assert/strict'
import { osmGeoJson } from '../src/data/osmExport.ts'

test('OSM export preserves source, truncation, point fallback and longitude-first coordinates', () => {
  const item = { id: 'way/2', coords: [13, 100], tags: { lit: 'no' }, name: 'Path' }
  const out = osmGeoJson({ campus: 'huamak', layer: 'paths', truncated: true, features: [
    { ...item, geometry: [[13, 100], [14, 101]] }, { ...item, id: 'way/3' }, { ...item, id: 'node/4' },
  ] })
  assert.equal(out.truncated, true)
  assert.match(out.attribution, /ODbL/)
  assert.deepEqual(out.features[0].geometry.coordinates, [[100, 13], [101, 14]])
  assert.deepEqual(out.features[1].geometry.coordinates, [100, 13])
  assert.equal(out.features[1].properties.representative_point, true)
  assert.equal(out.features[2].properties.representative_point, false)
  assert.equal(out.features[0].properties.lit, 'no')
})
