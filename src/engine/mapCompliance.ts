import type { CandidateRoute, Place } from '../types/accesspath'

type RouteComplianceFields = Pick<
  CandidateRoute,
  'id' | 'provider' | 'providerLabel' | 'originId' | 'destinationId'
>

type PlaceComplianceFields = Pick<Place, 'id'>

/**
 * Google Maps Platform Terms of Service guard:
 * Never render Google-sourced routes, polylines, or place pins on non-Google fallback maps (Leaflet/OSM).
 */
export function isGoogleSourcedRoute(route: Partial<RouteComplianceFields>): boolean {
  if (route.provider === 'google_baseline') return true
  if (typeof route.providerLabel === 'string' && /google/i.test(route.providerLabel)) return true
  if (typeof route.id === 'string' && /^google[-_]/i.test(route.id)) return true
  if (typeof route.originId === 'string' && /^google[-_]/i.test(route.originId)) return true
  if (typeof route.destinationId === 'string' && /^google[-_]/i.test(route.destinationId)) return true
  return false
}

export function isGoogleSourcedPlace(place: Partial<PlaceComplianceFields>): boolean {
  return typeof place.id === 'string' && /^google[-_]/i.test(place.id)
}

export function filterLeafletCompliantRoutes<T extends Partial<RouteComplianceFields>>(routes: T[]): T[] {
  return routes.filter((route) => !isGoogleSourcedRoute(route))
}

export function filterLeafletCompliantPlaces<T extends Partial<PlaceComplianceFields>>(places: T[]): T[] {
  return places.filter((place) => !isGoogleSourcedPlace(place))
}

export function sanitizeLeafletMapData<
  TRoute extends Partial<RouteComplianceFields> & { id: string },
  TPlace extends Partial<PlaceComplianceFields>,
>(input: {
  routes: TRoute[]
  places: TPlace[]
  selectedRouteId: string | null
}): {
  routes: TRoute[]
  places: TPlace[]
  selectedRouteId: string | null
  strippedGoogleRoutes: number
  strippedGooglePlaces: number
} {
  const routes = filterLeafletCompliantRoutes(input.routes)
  const places = filterLeafletCompliantPlaces(input.places)
  const selectedRouteId =
    input.selectedRouteId && routes.some((route) => route.id === input.selectedRouteId)
      ? input.selectedRouteId
      : (routes[0]?.id ?? null)

  return {
    routes,
    places,
    selectedRouteId,
    strippedGoogleRoutes: input.routes.length - routes.length,
    strippedGooglePlaces: input.places.length - places.length,
  }
}
