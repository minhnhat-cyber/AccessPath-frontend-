import { useEffect, useEffectEvent, useMemo, useRef } from 'react'
import L from 'leaflet'
import AddLocationAltRoundedIcon from '@mui/icons-material/AddLocationAltRounded'
import { CAMPUSES } from '../data/campuses'
import { sanitizeLeafletMapData } from '../engine/mapCompliance'
import { computeChallenge, computeTrust } from '../engine/routeEvaluator'
import type { OsmFeature } from '../hooks/useOsmAccessibility'
import type {
  CampusId,
  EvaluatedRoute,
  LatLng,
  NeedsGroupId,
  Obstacle,
  Place,
} from '../types/accesspath'

export type MapLayerType = 'default' | 'dark' | 'satellite'

export interface MapCanvasProps {
  campus: CampusId
  theme: 'light' | 'dark'
  mapLayer: MapLayerType
  campusFocus: number
  location: LatLng | null
  showTraffy: boolean
  osmFeatures?: OsmFeature[]
  onOsmSelect: (feature: OsmFeature) => void
  places: Place[]
  obstacles: Obstacle[]
  needsGroup: NeedsGroupId
  routes: EvaluatedRoute[]
  comparisonPath?: LatLng[]
  selectedRouteId: string | null
  selectedObstacleId: string | null
  activePlaceId: string | null
  directionsOpen: boolean
  navigating: boolean
  navStepIndex: number
  navDeviated: boolean
  pickLocationMode: boolean
  customPickerPrompt?: boolean
  pickedCoords: LatLng | null
  showObstacles: boolean
  onSelectRoute: (routeId: string) => void
  onSelectObstacle: (obstacleId: string) => void
  onSelectPlace: (place: Place) => void
  onPickCoords: (coords: LatLng) => void
  onOpenReportAt: (coords: LatLng, label?: string) => void
}

const TILE_URLS: Record<MapLayerType, { url: string; attribution: string; maxZoom: number }> = {
  default: {
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    attribution: '© OpenStreetMap · © CARTO',
    maxZoom: 20,
  },
  dark: {
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '© OpenStreetMap · © CARTO',
    maxZoom: 20,
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{x}/{y}',
    attribution: 'Tiles © Esri',
    maxZoom: 19,
  },
}

function getMidpoint(polyline: LatLng[]): LatLng {
  if (polyline.length === 0) return [13.7556, 100.6258]
  const midIdx = Math.floor(polyline.length / 2)
  if (polyline.length >= 2 && midIdx > 0) {
    const a = polyline[midIdx - 1]
    const b = polyline[midIdx]
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  }
  return polyline[midIdx]
}

export function MapCanvas({
  campus,
  theme,
  mapLayer,
  campusFocus, location, osmFeatures, onOsmSelect,
  places,
  obstacles,
  needsGroup,
  routes,
  selectedRouteId,
  selectedObstacleId,
  activePlaceId,
  directionsOpen,
  navigating,
  navStepIndex,
  navDeviated,
  pickLocationMode,
  customPickerPrompt,
  pickedCoords,
  showObstacles,
  onSelectRoute,
  onSelectObstacle,
  onSelectPlace,
  onPickCoords,
  onOpenReportAt,
}: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const tileRef = useRef<L.TileLayer | null>(null)
  const routesLayerRef = useRef<L.LayerGroup | null>(null)
  const obstaclesLayerRef = useRef<L.LayerGroup | null>(null)
  const placesLayerRef = useRef<L.LayerGroup | null>(null)
  const navLayerRef = useRef<L.LayerGroup | null>(null)
  const pickerLayerRef = useRef<L.LayerGroup | null>(null)

  const selectOsm = useEffectEvent(onOsmSelect)

  // Hard Google Maps Platform ToS guard: never render Google-sourced routes or places on Leaflet
  const compliant = useMemo(
    () => sanitizeLeafletMapData({ routes, places, selectedRouteId }),
    [routes, places, selectedRouteId]
  )
  const safeRoutes = compliant.routes
  const safePlaces = compliant.places
  const safeSelectedRouteId = compliant.selectedRouteId

  const pickModeRef = useRef(pickLocationMode)
  const onPickRef = useRef(onPickCoords)
  const onOpenReportRef = useRef(onOpenReportAt)

  useEffect(() => {
    pickModeRef.current = pickLocationMode
    onPickRef.current = onPickCoords
    onOpenReportRef.current = onOpenReportAt
  }, [pickLocationMode, onPickCoords, onOpenReportAt])

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const cfg = CAMPUSES[campus]

    const map = L.map(containerRef.current, {
      center: cfg.center,
      zoom: cfg.zoom,
      zoomControl: false,
      attributionControl: false,
      preferCanvas: false,
    })

    L.control.zoom({ position: 'bottomright' }).addTo(map)
    routesLayerRef.current = L.layerGroup().addTo(map)
    placesLayerRef.current = L.layerGroup().addTo(map)
    obstaclesLayerRef.current = L.layerGroup().addTo(map)
    navLayerRef.current = L.layerGroup().addTo(map)
    pickerLayerRef.current = L.layerGroup().addTo(map)

    map.on('click', (event: L.LeafletMouseEvent) => {
      const coords: LatLng = [
        Number(event.latlng.lat.toFixed(6)),
        Number(event.latlng.lng.toFixed(6)),
      ]
      if (pickModeRef.current) {
        onPickRef.current(coords)
      }
    })

    map.on('contextmenu', (event: L.LeafletMouseEvent) => {
      const coords: LatLng = [
        Number(event.latlng.lat.toFixed(6)),
        Number(event.latlng.lng.toFixed(6)),
      ]
      onOpenReportRef.current(coords, `Dropped pin (${coords[0].toFixed(4)}, ${coords[1].toFixed(4)})`)
    })

    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !osmFeatures) return
    const group = L.layerGroup().addTo(map)
    for (const feature of osmFeatures) {
      L.marker(feature.coords, {
        title: `${feature.source ?? "OpenStreetMap"}: ${feature.name}`,
        icon: L.divIcon({ className: 'gm-osm-marker', html: '<span aria-hidden="true">' + (feature.markerNumber ?? 'O') + '</span>', iconSize: [22, 22], iconAnchor: [11, 11] }),
      }).addTo(group).on('click', () => selectOsm(feature))
      if (feature.geometry) L.polyline(feature.geometry, { color: '#9333ea', weight: 4, opacity: 0.7 })
        .addTo(group).on('click', () => selectOsm(feature))
    }
    return () => { group.remove() }
  }, [osmFeatures])

  // Update tile layer when mapLayer changes
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (tileRef.current) {
      map.removeLayer(tileRef.current)
    }
    const spec = TILE_URLS[mapLayer]
    tileRef.current = L.tileLayer(spec.url, {
      maxZoom: spec.maxZoom,
      attribution: spec.attribution,
    }).addTo(map)
    tileRef.current.bringToBack()
  }, [mapLayer])

  // Fly to campus when campus switches
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const cfg = CAMPUSES[campus]
    map.flyTo(cfg.center, cfg.zoom, { duration: 0.75 })
  }, [campus, campusFocus])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !location || navigating) return
    map.stop().setView(location, 17, { animate: false })
    const dot = L.circleMarker(location, { radius: 9, fillColor: '#1764cf', color: '#fff',
      weight: 3, fillOpacity: 1 }).addTo(map).bindTooltip('Your approximate location')
    return () => { dot.remove() }
  }, [location, navigating])

  // Render campus place pins
  useEffect(() => {
    const group = placesLayerRef.current
    if (!group) return
    group.clearLayers()
    const campusPlaces = safePlaces.filter(p => p.campus === campus)
    for (const place of campusPlaces) {
      const isSelected = place.id === activePlaceId
      const html = `
        <div class="gm-place-pin ${isSelected ? 'active' : ''}" role="button" aria-label="${place.name}">
          <span class="gm-place-dot ${place.category}"></span>
          <span class="gm-place-label">${place.shortName}</span>
        </div>
      `
      const icon = L.divIcon({
        className: 'gm-div-icon',
        html,
        iconSize: [140, 32],
        iconAnchor: [12, 16],
      })
      const marker = L.marker(place.coords, { icon, zIndexOffset: isSelected ? 400 : 120 })
      marker.on('click', () => onSelectPlace(place))
      marker.addTo(group)
    }
  }, [safePlaces, campus, activePlaceId, onSelectPlace])

  // Render candidate & selected routes + Google Maps-style floating callout pills (non-Google routes only)
  useEffect(() => {
    const map = mapRef.current
    const group = routesLayerRef.current
    if (!map || !group) return
    group.clearLayers()

    if (!directionsOpen || safeRoutes.length === 0) return

    // Draw unselected routes first, selected route on top
    const ordered = [...safeRoutes].sort((a, b) =>
      a.id === safeSelectedRouteId ? 1 : b.id === safeSelectedRouteId ? -1 : 0
    )

    const allPoints: LatLng[] = []

    for (const route of ordered) {
      const isSelected = route.id === safeSelectedRouteId
      const totalBlocked = route.impassableConfirmed + route.impassableUnverified
      route.polyline.forEach((pt) => allPoints.push(pt))

      // Casing
      const casing = L.polyline(route.polyline, {
        color: isSelected
          ? theme === 'dark'
            ? '#0d234a'
            : '#1453ad'
          : theme === 'dark'
            ? '#1c2026'
            : '#5f6368',
        weight: isSelected ? 10 : 8,
        opacity: isSelected ? 0.92 : 0.45,
        lineJoin: 'round',
        lineCap: 'round',
      })
      casing.on('click', () => onSelectRoute(route.id))
      casing.addTo(group)

      // Inner route line (Google Maps blue for active, neutral grey for alternative)
      const mainLine = L.polyline(route.polyline, {
        color: isSelected
          ? totalBlocked > 0
            ? '#d93025'
            : theme === 'dark'
              ? '#5c9cff'
              : '#1a73e8'
          : theme === 'dark'
            ? '#9aa0a6'
            : '#b0b8c1',
        weight: isSelected ? 6 : 5,
        opacity: isSelected ? 1 : 0.9,
        dashArray: isSelected ? undefined : '8 7',
        lineJoin: 'round',
        lineCap: 'round',
      })
      mainLine.on('click', () => onSelectRoute(route.id))
      mainLine.addTo(group)

      // Walking dotted accent on active route
      if (isSelected) {
        const walkingDots = L.polyline(route.polyline, {
          color: '#ffffff',
          weight: 2.5,
          opacity: 0.72,
          dashArray: '1 9',
          lineCap: 'round',
        })
        walkingDots.addTo(group)
      }

      if (navigating || !isSelected) continue

      // Floating callout badge on route (Google Maps + UI.jpg inspired; NEVER says "Safe")
      const midpoint = getMidpoint(route.polyline)
      const statusText = totalBlocked
        ? [
            route.impassableConfirmed && `${route.impassableConfirmed} confirmed`,
            route.impassableUnverified && `${route.impassableUnverified} possible`,
          ].filter(Boolean).join(' · ') + (totalBlocked === 1 ? ' blocker' : ' blockers')
        : route.exceedsHardDetourCap ? 'Detour too long'
          : route.difficultCount > 0 ? `${route.difficultCount} difficult` : 'Access unverified'

      const badgeClass = totalBlocked ? 'gm-route-callout active blocked' : 'gm-route-callout active'

      const calloutHtml = `
        <div class="${badgeClass}" role="button" aria-label="${route.name}, ${route.durationMinutes} minutes, ${statusText}">
          <div class="gm-route-callout-top">
            <span class="gm-callout-time">${route.durationMinutes} min</span>
            ${route.isRecommended ? '<span class="gm-callout-chip">Best</span>' : ''}
            ${route.provider === 'ors_avoid' ? '<span class="gm-callout-chip alt">ORS</span>' : ''}
          </div>
          <div class="gm-route-callout-sub">${statusText}</div>
        </div>
      `
      const calloutMarker = L.marker(midpoint, {
        icon: L.divIcon({
          className: 'gm-div-icon',
          html: calloutHtml,
          iconSize: [168, 46],
          iconAnchor: [72, 65],
        }),
        zIndexOffset: 650,
      })
      calloutMarker.on('click', () => onSelectRoute(route.id))
      calloutMarker.addTo(group)
    }

    // Origin & Destination endpoints for the selected compliant route
    const activeRoute = safeRoutes.find((r) => r.id === safeSelectedRouteId) ?? safeRoutes[0]
    if (activeRoute && activeRoute.polyline.length >= 2) {
      const originPt = activeRoute.polyline[0]
      const destPt = activeRoute.polyline[activeRoute.polyline.length - 1]

      L.marker(originPt, {
        icon: L.divIcon({
          className: 'gm-div-icon',
          html: `<div class="gm-endpoint-origin" title="Origin"><span></span></div>`,
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        }),
        zIndexOffset: 700,
      }).addTo(group)

      L.marker(destPt, {
        icon: L.divIcon({
          className: 'gm-div-icon',
          html: `
            <div class="gm-endpoint-dest" title="Destination">
              <svg viewBox="0 0 28 38" width="28" height="38" aria-hidden="true">
                <path d="M14 1C6.8 1 1 6.8 1 14c0 9.6 13 23 13 23s13-13.4 13-23C27 6.8 21.2 1 14 1z" fill="#ea4335" stroke="#ffffff" stroke-width="2"/>
                <circle cx="14" cy="14" r="5" fill="#960a0a"/>
              </svg>
            </div>
          `,
          iconSize: [28, 38],
          iconAnchor: [14, 37],
        }),
        zIndexOffset: 720,
      }).addTo(group)
    }

    if (allPoints.length > 1 && !navigating && !pickLocationMode) {
      const bounds = L.latLngBounds(allPoints)
      const isDesktop = window.innerWidth >= 992
      map.fitBounds(bounds, {
        paddingTopLeft: isDesktop ? [450, 90] : [36, 175],
        paddingBottomRight: isDesktop ? [80, 90] : [36, 250],
        maxZoom: 17,
      })
    }
  }, [safeRoutes, safeSelectedRouteId, directionsOpen, theme, navigating, pickLocationMode, onSelectRoute])

  // Render obstacle markers
  useEffect(() => {
    const group = obstaclesLayerRef.current
    if (!group) return
    group.clearLayers()
    if (!showObstacles) return

    const campusObstacles = obstacles.filter((obs) => obs.campus === campus)

    for (const obs of campusObstacles) {
      const trust = computeTrust(obs, needsGroup)
      if (trust.status === 'removed') continue

      const challenge = computeChallenge(obs, needsGroup)
      const isSelected = obs.id === selectedObstacleId
      const symbol = challenge === 'impassable' ? '✕' : challenge === 'difficult' ? '!' : 'i'

      const html = `
        <div class="gm-obs-pin level-${challenge} status-${trust.status} ${isSelected ? 'selected' : ''}" role="button" aria-label="${obs.title} (${challenge}, ${trust.status})">
          <span class="gm-obs-glyph">${symbol}</span>
        </div>
      `
      const marker = L.marker(obs.coords, {
        icon: L.divIcon({
          className: 'gm-div-icon',
          html,
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        }),
        zIndexOffset: isSelected ? 800 : challenge === 'impassable' ? 600 : 450,
      })
      marker.on('click', () => onSelectObstacle(obs.id))
      marker.addTo(group)
    }
  }, [obstacles, campus, needsGroup, selectedObstacleId, showObstacles, onSelectObstacle])

  // Only display a position puck when a recent GPS fix is available.
  useEffect(() => {
    const map = mapRef.current
    const group = navLayerRef.current
    if (!map || !group) return
    group.clearLayers()

    if (!navigating) return
    if (!location) {
      const route = safeRoutes.find(r => r.id === selectedRouteId)
      const point = route?.steps[navStepIndex]?.coords
      if (point) map.panTo(point)
      return
    }
    const userCoords = location
    L.circle(userCoords, {
      radius: navDeviated ? 45 : 18,
      color: navDeviated ? '#f29900' : '#1a73e8',
      fillColor: navDeviated ? '#f29900' : '#4285f4',
      fillOpacity: 0.18,
      weight: 1.5,
    }).addTo(group)

    L.marker(userCoords, {
      icon: L.divIcon({
        className: 'gm-div-icon',
        html: `<div class="gm-nav-puck ${navDeviated ? 'deviated' : ''}"><span></span></div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      }),
      zIndexOffset: 900,
    }).addTo(group)

    map.flyTo(userCoords, 17, { duration: 0.55 })
  }, [navigating, location, navStepIndex, navDeviated, safeRoutes, selectedRouteId])

  // Render picked pin when user is selecting coordinates for a report
  useEffect(() => {
    const group = pickerLayerRef.current
    if (!group) return
    group.clearLayers()

    if (!pickedCoords) return
    L.marker(pickedCoords, {
      icon: L.divIcon({
        className: 'gm-div-icon',
        html: `<div class="gm-picked-pin"><span>+</span></div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      }),
      zIndexOffset: 950,
    }).addTo(group)
  }, [pickedCoords])

  return (
    <div className={`gm-map-wrapper ${pickLocationMode ? 'picking-mode' : ''}`}>
      <div
        ref={containerRef}
        className="gm-leaflet-container"
        role="application"
        aria-label={`Interactive AccessPath map of ${CAMPUSES[campus].name}`}
      />

      {pickLocationMode && !customPickerPrompt && (
        <div className="gm-pick-banner shadow-sm" role="status">
          <AddLocationAltRoundedIcon fontSize="small" />
          <span>Click anywhere on the map to set the obstacle location</span>
        </div>
      )}

      {/* Clean non-Google attribution strip */}
      <div className="gm-attribution">
        <span>{CAMPUSES[campus].name} · {TILE_URLS[mapLayer].attribution}</span>
      </div>
    </div>
  )
}
