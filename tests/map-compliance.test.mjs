import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  filterLeafletCompliantPlaces,
  filterLeafletCompliantRoutes,
  isGoogleSourcedPlace,
  isGoogleSourcedRoute,
  sanitizeLeafletMapData,
} from '../src/engine/mapCompliance.ts'

describe('Google Maps Platform ToS guard for Leaflet fallback map', () => {
  const routes = [
    {
      id: 'live-1',
      provider: 'google_baseline',
      providerLabel: 'Google Routes',
      originId: 'hm-au-gate',
      destinationId: 'hm-sports',
    },
    {
      id: 'live-2',
      provider: 'ors_wheelchair',
      providerLabel: 'openrouteservice',
      originId: 'hm-au-gate',
      destinationId: 'hm-sports',
    },
    {
      id: 'live-3',
      provider: 'ors_avoid',
      providerLabel: 'openrouteservice',
      originId: 'google-huamak-ChIJ123',
      destinationId: 'hm-sports',
    },
    {
      id: 'live-4',
      provider: 'ors_wheelchair',
      providerLabel: 'Google Walking Fallback',
      originId: 'hm-au-gate',
      destinationId: 'hm-ram-bus',
    },
    {
      id: 'live-5',
      provider: 'valhalla',
      providerLabel: 'Valhalla',
      originId: 'hm-au-gate',
      destinationId: 'hm-ram-bus',
    },
  ]

  const places = [
    { id: 'hm-au-gate', name: 'AU Hua Mak' },
    { id: 'google-huamak-ChIJ123', name: 'Google Places Result' },
    { id: 'sv-cl-tower', name: 'CL Building' },
  ]

  test('detects Google-sourced routes by provider, providerLabel, id, or Google Place endpoints', () => {
    assert.equal(isGoogleSourcedRoute(routes[0]), true)
    assert.equal(isGoogleSourcedRoute(routes[1]), false)
    assert.equal(isGoogleSourcedRoute(routes[2]), true)
    assert.equal(isGoogleSourcedRoute(routes[3]), true)
    assert.equal(isGoogleSourcedRoute(routes[4]), false)
  })

  test('detects and strips Google-sourced places', () => {
    assert.equal(isGoogleSourcedPlace(places[0]), false)
    assert.equal(isGoogleSourcedPlace(places[1]), true)
    const safePlaces = filterLeafletCompliantPlaces(places)
    assert.deepEqual(
      safePlaces.map((p) => p.id),
      ['hm-au-gate', 'sv-cl-tower']
    )
  })

  test('filterLeafletCompliantRoutes removes all Google-sourced routes', () => {
    const safeRoutes = filterLeafletCompliantRoutes(routes)
    assert.deepEqual(
      safeRoutes.map((r) => r.id),
      ['live-2', 'live-5']
    )
  })

  test('sanitizeLeafletMapData strips Google routes/places and reassigns selectedRouteId safely', () => {
    const sanitized = sanitizeLeafletMapData({
      routes,
      places,
      selectedRouteId: 'live-1',
    })
    assert.deepEqual(
      sanitized.routes.map((r) => r.id),
      ['live-2', 'live-5']
    )
    assert.deepEqual(
      sanitized.places.map((p) => p.id),
      ['hm-au-gate', 'sv-cl-tower']
    )
    assert.equal(sanitized.selectedRouteId, 'live-2')
    assert.equal(sanitized.strippedGoogleRoutes, 3)
    assert.equal(sanitized.strippedGooglePlaces, 1)
  })

  test('sanitizeLeafletMapData returns null selectedRouteId when only Google routes exist', () => {
    const sanitized = sanitizeLeafletMapData({
      routes: [routes[0]],
      places: [places[1]],
      selectedRouteId: 'live-1',
    })
    assert.equal(sanitized.routes.length, 0)
    assert.equal(sanitized.places.length, 0)
    assert.equal(sanitized.selectedRouteId, null)
    assert.equal(sanitized.strippedGoogleRoutes, 1)
    assert.equal(sanitized.strippedGooglePlaces, 1)
  })
})
