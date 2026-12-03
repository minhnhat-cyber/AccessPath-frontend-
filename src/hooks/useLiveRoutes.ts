import { useEffect, useMemo, useState } from 'react'
import { formatDistance } from '../engine/routeEvaluator'
import type { CandidateRoute, LatLng, NeedsGroupId, Place, RouteStep } from '../types/accesspath'

type Point = { lat: number; lng: number }
type ProviderRoute = {
  source: 'google' | 'ors'
  distanceMeters: number
  durationSeconds: number
  path: Point[]
  steps: { instruction: string; point: Point; distanceMeters: number; maneuver?: string }[]
  warnings: string[]
}
type Result = { key: string; routes: CandidateRoute[]; status: string }
const EMPTY_ROUTES: CandidateRoute[] = []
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
) {
  const avoidance = JSON.stringify(blockedCoordinates.slice(0, 30))
  const key = enabled && origin && destination && origin.id !== destination.id
    ? JSON.stringify([origin.id, destination.id, group, avoidance])
    : ''
  const [result, setResult] = useState<Result>()

  useEffect(() => {
    if (!key || !origin || !destination) return
    const controller = new AbortController()
    const point = ([lat, lng]: LatLng): Point => ({ lat, lng })
    const avoid = (JSON.parse(avoidance) as LatLng[]).map(point)
    const wheelchair = group === 'wheelchair'
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch('/api/routes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ origin: point(origin.coords), destination: point(destination.coords), wheelchair, avoid }),
          signal: controller.signal,
        })
        if (!response.ok) throw new Error('Routing service unavailable')
        const data = await response.json() as { routes: ProviderRoute[]; unavailableProviders: string[] }
        const routes = data.routes.map((route, index): CandidateRoute => {
          const providerLabel = route.source === 'google' ? 'Google Routes' : 'openrouteservice'
          return {
            id: `live-${key}-${index}`,
            campus: origin.campus,
            originId: origin.id,
            destinationId: destination.id,
            name: avoid.length ? 'Detour' : `Route ${index + 1}`,
            provider: route.source === 'google' ? 'google_baseline' : avoid.length ? 'ors_avoid' : 'ors_wheelchair',
            providerLabel,
            distanceMeters: route.distanceMeters,
            durationMinutes: Math.ceil(route.durationSeconds / 60),
            polyline: route.path.map(({ lat, lng }) => [lat, lng]),
            warnings: route.warnings,
            steps: (route.steps ?? []).map(({ instruction, point: { lat, lng }, distanceMeters, maneuver }) => ({
              instruction, coords: [lat, lng], distanceText: formatDistance(distanceMeters),
              maneuver: MANEUVERS[maneuver ?? ''] ?? 'straight',
            })),
          }
        })
        if (controller.signal.aborted) return
        const unavailable = data.unavailableProviders.map((source) => source === 'google' ? 'Google Routes' : 'openrouteservice')
        const status = unavailable.length ? `${unavailable.join(' and ')} unavailable.`
          : routes.length ? '' : 'No routes found for these points.'
        setResult({ key, routes, status })
      } catch {
        if (!controller.signal.aborted) setResult({ key, routes: EMPTY_ROUTES, status: 'Could not load routes. Check that the backend is running.' })
      }
    }, 300)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [key, origin, destination, group, avoidance])

  return useMemo(() => {
    if (!key) return { routes: EMPTY_ROUTES, status: '', loading: false }
    if (result?.key !== key) return { routes: EMPTY_ROUTES, status: 'Finding routes…', loading: true }
    return { routes: result.routes, status: result.status, loading: false }
  }, [key, result])
}

const EMPTY_COORDINATES: LatLng[] = []
