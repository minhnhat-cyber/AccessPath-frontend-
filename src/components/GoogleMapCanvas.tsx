import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { CAMPUSES } from '../data/campuses'
import { sanitizeLeafletMapData } from '../engine/mapCompliance'
import type { LatLng } from '../types/accesspath'
import { MapCanvas } from './MapCanvas'
import type { MapCanvasProps } from './MapCanvas'
import { loadGoogleMaps } from './googleMaps'
import type { MapInstance, MapsApi } from './googleMaps'
const toPoint = ([lat, lng]: LatLng) => ({ lat, lng })
type TraffyArea = { id: string; coords: LatLng; label: string; count: number }

export function GoogleMapCanvas(props: MapCanvasProps) {
  const container = useRef<HTMLDivElement>(null)
  const [mapState, setMapState] = useState<{ map: MapInstance; api: MapsApi }>()
  const [error, setError] = useState('')
  const { showTraffy, location, osmFeatures } = props
  const [traffy, setTraffy] = useState<{ campus: string; areas: TraffyArea[]; message: string }>()
  const {
    campus, mapLayer, routes, comparisonPath, selectedRouteId, places, obstacles, showObstacles,
    pickLocationMode, pickedCoords, navigating, navStepIndex, activePlaceId, selectedObstacleId,
  } = props
  const selectOsm = useEffectEvent(props.onOsmSelect)
  const selectedRoute = routes.find((route) => route.id === selectedRouteId)
  const selectedPath = selectedRoute?.polyline
  const navigationPoint = navigating && !location ? selectedRoute?.steps[navStepIndex]?.coords : undefined
  const selectedPlace = places.find((place) => place.id === activePlaceId)
  const selectedObstacle = obstacles.find((obstacle) => obstacle.id === selectedObstacleId)
  const onPickCoords = useEffectEvent(props.onPickCoords)
  const onOpenReportAt = useEffectEvent(props.onOpenReportAt)
  const onSelectRoute = useEffectEvent(props.onSelectRoute)
  const onSelectPlace = useEffectEvent(props.onSelectPlace)
  const onSelectObstacle = useEffectEvent(props.onSelectObstacle)

  useEffect(() => {
    let active = true
    const onAuthFailure = () => {
      if (active) setError('Campus map · Google Maps unavailable')
    }
    window.addEventListener('accesspath-maps-auth-failed', onAuthFailure)
    void loadGoogleMaps().then((api) => {
      if (!active || !container.current) return
      const initial = CAMPUSES.huamak
      setMapState({ map: new api.Map(container.current, { center: toPoint(initial.center), zoom: initial.zoom, disableDefaultUI: true, zoomControl: true }), api })
    }).catch(onAuthFailure)
    return () => {
      active = false
      window.removeEventListener('accesspath-maps-auth-failed', onAuthFailure)
    }
  }, [])

  useEffect(() => {
    const config = CAMPUSES[campus]
    mapState?.map.setCenter(toPoint(config.center))
    mapState?.map.setZoom(config.zoom)
  }, [campus, mapState, props.campusFocus])

  useEffect(() => {
    mapState?.map.setMapTypeId(mapLayer === 'satellite' ? 'satellite' : 'roadmap')
  }, [mapLayer, mapState])

  useEffect(() => {
    if (!mapState || !location) return
    const { map, api } = mapState
    map.setCenter(toPoint(location))
    map.setZoom(17)
    const marker = new api.Marker({ map, position: toPoint(location), title: 'Your approximate location', zIndex: 12,
      icon: { path: 'M -8 0 a 8 8 0 1 0 16 0 a 8 8 0 1 0 -16 0', fillColor: '#1764cf',
        fillOpacity: 1, strokeColor: '#fff', strokeWeight: 3, scale: 1 } })
    return () => marker.setMap(null)
  }, [mapState, location])

  useEffect(() => {
    if (!mapState || !osmFeatures) return
    const { map, api } = mapState
    const cleanups = osmFeatures.map((feature) => {
      const marker = new api.Marker({
        map, position: toPoint(feature.coords), clickable: !pickLocationMode, title: `${feature.source ?? "OpenStreetMap"}: ${feature.name}`, label: feature.markerNumber?.toString() ?? 'O', zIndex: 3,
        icon: { path: 'M 0 -9 L 9 0 L 0 9 L -9 0 Z', fillColor: '#a78bfa', fillOpacity: 1,
          scale: 1, strokeColor: '#4c1d95', strokeWeight: 2 },
      })
      const click = marker.addListener('click', () => selectOsm(feature))
      const line = feature.geometry ? new api.Polyline({
        map, clickable: !pickLocationMode, path: feature.geometry.map(toPoint), strokeColor: '#9333ea', strokeWeight: 4, strokeOpacity: 0.7, zIndex: 0,
      }) : undefined
      const lineClick = line?.addListener('click', () => selectOsm(feature))
      return () => { click.remove(); lineClick?.remove(); marker.setMap(null); line?.setMap(null) }
    })
    return () => cleanups.forEach((remove) => remove())
  }, [mapState, osmFeatures, pickLocationMode])

  useEffect(() => {
    const visiblePath = [...(selectedPath ?? []), ...(comparisonPath ?? [])]
    if (!mapState || navigating || pickLocationMode || !visiblePath.length) return
    const bounds = visiblePath.reduce((area, [lat, lng]) => ({
      north: Math.max(area.north, lat), south: Math.min(area.south, lat),
      east: Math.max(area.east, lng), west: Math.min(area.west, lng),
    }), { north: -90, south: 90, east: -180, west: 180 })
    mapState.map.fitBounds(bounds, 80)
  }, [mapState, navigating, pickLocationMode, selectedPath, comparisonPath])

  useEffect(() => {
    if (!mapState || !comparisonPath?.length) return
    const line = new mapState.api.Polyline({
      map: mapState.map, path: comparisonPath.map(toPoint), clickable: false, strokeColor: '#7c3aed',
      strokeWeight: 5, strokeOpacity: 0, zIndex: 4,
      icons: [{ icon: { path: 'M 0,-1 0,1', strokeColor: '#7c3aed', strokeOpacity: 1, scale: 3 },
        offset: '0', repeat: '14px' }],
    })
    return () => line.setMap(null)
  }, [mapState, comparisonPath])

  useEffect(() => {
    if (!showTraffy) return
    const controller = new AbortController()
    const { signal } = controller
    void fetch(`/api/traffy?campus=${campus}`, { signal }).then(async (response) => {
      if (!response.ok) throw new Error()
      const data = await response.json() as { configured: boolean; areas: TraffyArea[] }
      if (!signal.aborted) setTraffy({ campus, areas: data.areas, message: data.configured
        ? data.areas.length ? '' : 'No recent reports near this campus.'
        : 'Traffy Exchange is not configured.' })
    }).catch(() => {
      if (!signal.aborted) setTraffy({ campus, areas: [], message: 'Traffy data is unavailable.' })
    })
    return () => controller.abort()
  }, [showTraffy, campus])

  useEffect(() => {
    if (!mapState || !showTraffy || traffy?.campus !== campus) return
    const { map, api } = mapState
    const markers = traffy.areas.map((area) => new api.Marker({
      map, position: toPoint(area.coords), clickable: false,
      title: `Traffy Fondue: ${area.count} ${area.label.toLowerCase()} report(s) in this area`,
      label: String(area.count), zIndex: 6,
      icon: { path: 'M -10 0 a 10 10 0 1 0 20 0 a 10 10 0 1 0 -20 0',
        fillColor: '#fbbf24', fillOpacity: 1, scale: 1.25, strokeColor: '#78350f', strokeWeight: 2 },
    }))
    return () => markers.forEach((marker) => marker.setMap(null))
  }, [mapState, showTraffy, traffy, campus])

  useEffect(() => {
    if (!mapState) return
    const { map } = mapState
    map.setOptions({ draggableCursor: pickLocationMode ? 'crosshair' : null })
    const click = map.addListener('click', ({ latLng }) => {
      if (pickLocationMode && latLng) onPickCoords([latLng.lat(), latLng.lng()])
    })
    const context = map.addListener('rightclick', ({ latLng }) => {
      if (latLng) onOpenReportAt([latLng.lat(), latLng.lng()])
    })
    return () => { click.remove(); context.remove() }
  }, [mapState, pickLocationMode])

  useEffect(() => {
    if (!mapState) return
    const { map, api } = mapState
    const lines = routes.map((route) => {
      const selected = route.id === selectedRouteId
      const line = new api.Polyline({
        map, clickable: !pickLocationMode, path: route.polyline.map(toPoint), strokeColor: selected ? '#1764cf' : '#65758c',
        strokeWeight: selected ? 7 : 4, zIndex: selected ? 2 : 1,
      })
      const listener = line.addListener('click', () => onSelectRoute(route.id))
      return () => { listener.remove(); line.setMap(null) }
    })
    return () => lines.forEach((remove) => remove())
  }, [mapState, routes, selectedRouteId, pickLocationMode])

  useEffect(() => {
    if (!mapState) return
    const { map, api } = mapState
    const placeMarkers = places.filter(place => place.campus === campus).map((place) => {
      const marker = new api.Marker({
        map, position: toPoint(place.coords), title: place.name, clickable: !pickLocationMode,
        icon: {
          path: 'M -5 0 a 5 5 0 1 0 10 0 a 5 5 0 1 0 -10 0',
          fillColor: '#1764cf', fillOpacity: 1, scale: 1, strokeColor: '#fff', strokeWeight: 2,
        },
      })
      const listener = marker.addListener('click', () => onSelectPlace(place))
      return () => { listener.remove(); marker.setMap(null) }
    })
    const obstacleMarkers = (showObstacles ? obstacles : []).filter((obstacle) => obstacle.campus === campus).map((obstacle) => {
      const marker = new api.Marker({ map, position: toPoint(obstacle.coords), title: obstacle.title, clickable: !pickLocationMode, label: '!', zIndex: 5 })
      const listener = marker.addListener('click', () => onSelectObstacle(obstacle.id))
      return () => { listener.remove(); marker.setMap(null) }
    })
    return () => [...placeMarkers, ...obstacleMarkers].forEach((remove) => remove())
  }, [mapState, campus, places, obstacles, showObstacles, pickLocationMode])

  useEffect(() => {
    if (!mapState) return
    const coords = navigationPoint ?? pickedCoords
    if (!coords) return
    const { map, api } = mapState
    const marker = new api.Marker({ map, position: toPoint(coords), title: navigating ? 'Current step' : 'Report location', zIndex: 10 })
    if (navigating) map.setCenter(toPoint(coords))
    return () => marker.setMap(null)
  }, [mapState, navigating, navigationPoint, pickedCoords])

  useEffect(() => {
    const coords = selectedPlace?.coords ?? selectedObstacle?.coords
    if (coords) mapState?.map.setCenter(toPoint(coords))
  }, [mapState, selectedPlace, selectedObstacle])

  if (error) {
    const leafletSafe = sanitizeLeafletMapData({
      routes: props.routes,
      places: props.places,
      selectedRouteId: props.selectedRouteId,
    })
    return <>
      <MapCanvas
        {...props}
        places={leafletSafe.places}
        routes={leafletSafe.routes}
        selectedRouteId={leafletSafe.selectedRouteId}
      />
      {!pickLocationMode && !navigating && (!props.directionsOpen || leafletSafe.strippedGoogleRoutes > 0 || showTraffy) &&
        <div className="ap-map-notice" role="status">
        {showTraffy ? 'Traffy unavailable on the campus map.' : error}
        {leafletSafe.strippedGoogleRoutes > 0 && ' Google routes are hidden on this map.'}
      </div>}
    </>
  }

  return (
    <div className="gm-map-wrapper">
      <div className="gm-leaflet-container" ref={container} aria-label="AccessPath Google Maps" />
      {((!mapState && !props.directionsOpen) || (pickLocationMode && !props.customPickerPrompt)) && <div className={mapState ? "gm-pick-banner" : "ap-map-notice"} role="status">
        {mapState ? 'Click the map to set the obstacle location' : 'Loading Google Maps…'}
      </div>}
      {!pickLocationMode && !navigating && <div className="ap-map-notice">
        {showTraffy && <div className="gm-traffy-status" role="status">
          <span className="gm-exp-badge">Experimental</span>{' '}
          {traffy?.campus === campus
            ? traffy.message || <><a href="https://exchange.traffy.in.th/docs.html" target="_blank" rel="noreferrer">Traffy Fondue</a> · Reports by area</>
            : 'Loading Traffy reports…'}
        </div>}
      </div>}
    </div>
  )
}
