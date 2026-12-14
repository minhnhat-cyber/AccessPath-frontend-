import { useEffect, useMemo, useState } from 'react'
import { formatDistance } from '../engine/routeEvaluator'
import type { CandidateRoute, LatLng, NeedsGroupId, Place, RouteStep } from '../types/accesspath'

type Point = { lat: number; lng: number }
type ProviderRoute = {
  source: 'google' | 'ors' | 'valhalla'
  distanceMeters: number
  durationSeconds: number
  path: Point[]
  steps: { instruction: string; point: Point; distanceMeters: number; maneuver?: string }[]
  warnings: string[]
}
type Result = {
  key: string
  routes: CandidateRoute[]
  lastGoodRoutes: CandidateRoute[]
  status: string
  networkError: 'offline' | 'timeout' | 'error' | null
}
const EMPTY_ROUTES: CandidateRoute[] = []
const ROUTE_FETCH_TIMEOUT_MS = 12_000
const PROVIDER_LABELS: Record<ProviderRoute['source'], string> = {
  google: 'Google Routes', ors: 'openrouteservice', valhalla: 'Valhalla',
}
const MANEUVERS: Record<string, RouteStep['maneuver']> = {
  TURN_LEFT: 'left', TURN_RIGHT: 'right', TURN_SLIGHT_LEFT: 'slight-left',
  TURN_SLIGHT_RIGHT: 'slight-right', DEPART: 'depart', DESTINATION: 'arrive',
}

export function useLiveRoutes(
  enabled: boolean,
  origin: Place | undefined,
  destination: Place | undefined,
  group: NeedsGroupId,
  blockedCoordinates: LatLng[] = EMPTY_COORDINATES,
  compareValhalla = false,
) {
  const avoidance = JSON.stringify(blockedCoordinates.slice(0, 30))
  const key = enabled && origin && destination && origin.id !== destination.id
    ? JSON.stringify([origin.id, destination.id, group, avoidance, compareValhalla])
    : ''
  const [result, setResult] = useState<Result>()

  useEffect(() => {
    if (!key || !origin || !destination) return
    const controller = new AbortController()
    const point = ([lat, lng]: LatLng): Point => ({ lat, lng })
    const avoid = (JSON.parse(avoidance) as LatLng[]).map(point)
    const wheelchair = group === 'wheelchair'
    const comparison = compareValhalla ? wheelchair ? 'wheelchair' : group === 'vision' ? 'blind' : 'foot' : undefined
    const timer = window.setTimeout(async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setResult((prev) => ({
          key,
          routes: EMPTY_ROUTES,
          lastGoodRoutes: prev?.lastGoodRoutes ?? EMPTY_ROUTES,
          status: 'Offline — cannot fetch new routes. Loaded session directions remain available.',
          networkError: 'offline',
        }))
        return
      }
      let timedOut = false
      const timeoutId = window.setTimeout(() => {
        timedOut = true
        controller.abort()
      }, ROUTE_FETCH_TIMEOUT_MS)
      try {
        const response = await fetch('/api/routes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ origin: point(origin.coords), destination: point(destination.coords), wheelchair, avoid, comparison }),
          signal: controller.signal,
        })
        if (!response.ok) throw new Error('Routing service unavailable')
        const data = await response.json() as { routes: ProviderRoute[]; unavailableProviders: string[] }
        const routes = data.routes.map((route, index): CandidateRoute => {
          const providerLabel = PROVIDER_LABELS[route.source]
          return {
            id: `live-${key}-${index}`,
            campus: origin.campus,
            originId: origin.id,
            destinationId: destination.id,
            name: avoid.length ? 'Detour' : `Route ${index + 1}`,
            provider: route.source === 'valhalla' ? 'valhalla' : route.source === 'google'
              ? 'google_baseline' : avoid.length ? 'ors_avoid' : 'ors_wheelchair',
            providerLabel,
            distanceMeters: route.distanceMeters,
            durationMinutes: Math.ceil(route.durationSeconds / 60),
            polyline: route.path.map(({ lat, lng }) => [lat, lng]),
            warnings: route.warnings,
            steps: (route.steps ?? []).map(({ instruction, point: { lat, lng }, distanceMeters, maneuver }) => ({
              instruction, coords: [lat, lng], distanceMeters, distanceText: formatDistance(distanceMeters),
              maneuver: MANEUVERS[maneuver ?? ''] ?? 'straight',
            })),
          }
        })
        if (controller.signal.aborted) return
        const unavailable = data.unavailableProviders.map((source) => PROVIDER_LABELS[source as ProviderRoute['source']] ?? source)
        const status = unavailable.length ? `${unavailable.join(' and ')} unavailable.`
          : routes.length ? '' : 'No routes found for these points.'
        setResult((prev) => ({
          key,
          routes,
          lastGoodRoutes: routes.length > 0 ? routes : (prev?.lastGoodRoutes ?? EMPTY_ROUTES),
          status,
          networkError: null,
        }))
      } catch {
        if (timedOut) {
          setResult((prev) => ({
            key,
            routes: EMPTY_ROUTES,
            lastGoodRoutes: prev?.lastGoodRoutes ?? EMPTY_ROUTES,
            status: compareValhalla
              ? 'Valhalla request timed out.'
              : 'Routing request timed out. Showing last loaded session directions if available.',
            networkError: 'timeout',
          }))
        } else if (!controller.signal.aborted) {
          const offlineNow = typeof navigator !== 'undefined' && navigator.onLine === false
          setResult((prev) => ({
            key,
            routes: EMPTY_ROUTES,
            lastGoodRoutes: prev?.lastGoodRoutes ?? EMPTY_ROUTES,
            status: offlineNow
              ? 'Offline — cannot load new routes. Loaded session directions remain available.'
              : compareValhalla
                ? 'Valhalla is unavailable.'
                : 'Could not load routes (network or backend unavailable).',
            networkError: offlineNow ? 'offline' : 'error',
          }))
        }
      } finally {
        window.clearTimeout(timeoutId)
      }
    }, 300)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [key, origin, destination, group, avoidance, compareValhalla])

  return useMemo(() => {
    const lastGoodRoutes = result?.lastGoodRoutes ?? EMPTY_ROUTES
    if (!key) return { routes: EMPTY_ROUTES, lastGoodRoutes, status: '', loading: false, networkError: null as Result['networkError'] }
    if (result?.key !== key) return { routes: EMPTY_ROUTES, lastGoodRoutes, status: 'Finding routes…', loading: true, networkError: null as Result['networkError'] }
    return { routes: result.routes, lastGoodRoutes, status: result.status, loading: false, networkError: result.networkError }
  }, [key, result])
}

const EMPTY_COORDINATES: LatLng[] = []
