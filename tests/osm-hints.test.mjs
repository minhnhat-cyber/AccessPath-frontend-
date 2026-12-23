import { test } from 'node:test'
import assert from 'node:assert/strict'
import { routeHints, visibleHints } from '../src/engine/osmRouteHints.ts'

const route = [[13, 100], [13, 100.002]]
const node = (id, tags, lat = 13) => ({ id: 'node/' + id, coords: [lat, 100 + id * 0.0002], tags })

test('route hints respect profile and prefer specific warnings over generic crossings', () => {
  const crossing = node(1, { highway: 'crossing' })
  const sound = { ...node(2, { 'traffic_signals:sound': 'no' }), coords: crossing.coords }
  const features = [crossing, sound, node(3, { wheelchair: 'no' }), node(4, { incline: '-6%' })]
  const names = group => routeHints(route, group, features).map(h => h.name)
  assert.deepEqual(names('vision'), ['No audible signal'])
  assert.deepEqual(names('wheelchair'), ['Wheelchair access marked no', 'Slope 6%'])
  assert.deepEqual(names('mobility'), ['Slope 6%'])
})

test('exclude remote, elevated and unknown features, deduplicate and advance through three markers', () => {
  const stairs = id => node(id, { highway: 'steps' })
  const hints = routeHints(route, 'wheelchair', [stairs(5), stairs(2), stairs(3), stairs(4), stairs(2),
    node(1, { highway: 'steps' }, 13.001), node(6, { highway: 'steps', layer: '1' }), node(7, {})])
  assert.equal(hints.length, 4)
  assert.deepEqual(visibleHints(hints).map(h => h.id), ['node/2','node/3','node/4'])
  assert.deepEqual(visibleHints(hints, 60).map(h => h.id), ['node/3','node/4','node/5'])
  assert.deepEqual(routeHints([], 'vision', [stairs(1)]), [])
})

test('match narrow walkways by actual vertices, never by road or building widths', () => {
  const way = { id: 'way/1', coords: [13.001, 100], geometry: [[13.001, 100], [13, 100.001]], tags: { highway: 'footway', width: '0.8' } }
  const hints = routeHints(route, 'mobility', [way, { ...way, id: 'way/2', tags: { highway: 'residential', width: '0.7' } }])
  assert.deepEqual(hints.map(h => h.coords), [[13, 100.001]])
})
