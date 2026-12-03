import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { CAMPUSES } from '../data/campuses'
import type { LatLng } from '../types/accesspath'
import { MapCanvas } from './MapCanvas'
import type { MapCanvasProps } from './MapCanvas'
import { loadGoogleMaps } from './googleMaps'
import type { MapInstance, MapsApi } from './googleMaps'

const toPoint = ([lat, lng]: LatLng) => ({ lat, lng })

export function GoogleMapCanvas(props: MapCanvasProps) {
  const container = useRef<HTMLDivElement>(null)
  const [mapState, setMapState] = useState<{ map: MapInstance; api: MapsApi }>()
  const [error, setError] = useState('')
  const {
    campus, mapLayer, routes, selectedRouteId, places, obstacles, showObstacles,
    pickLocationMode, pickedCoords, navigating, navStepIndex, activePlaceId, selectedObstacleId,
  } = props
  const selectedRoute = routes.find((route) => route.id === selectedRouteId)
  const selectedPath = selectedRoute?.polyline
  const navigationPoint = navigating ? selectedRoute?.steps[navStepIndex]?.coords : undefined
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
      if (active) setError('Google Maps is unavailable. Showing the campus map.')
    }
    window.addEventListener('accesspath-maps-auth-failed', onAuthFailure)
    void loadGoogleMaps().then((api) => {
      if (!active || !container.current) return
      const initial = CAMPUSES.huamak
      setMapState({ map: new api.Map(container.current, { center: toPoint(initial.center), zoom: initial.zoom }), api })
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
  }, [campus, mapState])

  useEffect(() => {
    mapState?.map.setMapTypeId(mapLayer === 'satellite' ? 'satellite' : 'roadmap')
  }, [mapLayer, mapState])

  useEffect(() => {
    if (!mapState || navigating || !selectedPath?.length) return
    const bounds = selectedPath.reduce((area, [lat, lng]) => ({
      north: Math.max(area.north, lat), south: Math.min(area.south, lat),
      east: Math.max(area.east, lng), west: Math.min(area.west, lng),
    }), { north: -90, south: 90, east: -180, west: 180 })
    mapState.map.fitBounds(bounds, 80)
  }, [mapState, navigating, selectedPath])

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
        map, path: route.polyline.map(toPoint), strokeColor: selected ? '#1764cf' : '#65758c',
        strokeWeight: selected ? 7 : 4, zIndex: selected ? 2 : 1,
      })
      const listener = line.addListener('click', () => onSelectRoute(route.id))
      return () => { listener.remove(); line.setMap(null) }
    })
    return () => lines.forEach((remove) => remove())
  }, [mapState, routes, selectedRouteId])

  useEffect(() => {
    if (!mapState) return
    const { map, api } = mapState
    const placeMarkers = places.filter((place) => place.campus === campus).map((place) => {
      const marker = new api.Marker({
        map, position: toPoint(place.coords), title: place.name,
        icon: {
          path: 'M -5 0 a 5 5 0 1 0 10 0 a 5 5 0 1 0 -10 0',
          fillColor: '#1764cf', fillOpacity: 1, scale: 1, strokeColor: '#fff', strokeWeight: 2,
        },
      })
      const listener = marker.addListener('click', () => onSelectPlace(place))
      return () => { listener.remove(); marker.setMap(null) }
    })
    const obstacleMarkers = (showObstacles ? obstacles : []).filter((obstacle) => obstacle.campus === campus).map((obstacle) => {
      const marker = new api.Marker({ map, position: toPoint(obstacle.coords), title: obstacle.title, label: '!', zIndex: 5 })
      const listener = marker.addListener('click', () => onSelectObstacle(obstacle.id))
      return () => { listener.remove(); marker.setMap(null) }
    })
    return () => [...placeMarkers, ...obstacleMarkers].forEach((remove) => remove())
  }, [mapState, campus, places, obstacles, showObstacles])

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

  if (error) return <>
    <MapCanvas {...props} places={props.places.filter((place) => !place.id.startsWith('google-'))}
      routes={props.routes.filter((route) => route.provider !== 'google_baseline'
        && !route.originId.startsWith('google-') && !route.destinationId.startsWith('google-'))} />
    <div className="gm-pick-banner" role="status">{error}</div>
  </>

  return (
    <div className="gm-map-wrapper">
      <div className="gm-leaflet-container" ref={container} aria-label="AccessPath Google Maps" />
      {(!mapState || pickLocationMode) && <div className="gm-pick-banner" role="status">
        {mapState ? 'Click the map to set the obstacle location' : 'Loading Google Maps…'}
      </div>}
      <div className="gm-right-controls">
        <div className="gm-campus-switch shadow-sm" role="group" aria-label="Campus">
          <button type="button" className={campus === 'huamak' ? 'active' : ''} onClick={() => props.onSwitchCampus('huamak')}>Hua Mak</button>
          <button type="button" className={campus === 'suvarnabhumi' ? 'active' : ''} onClick={() => props.onSwitchCampus('suvarnabhumi')}>Suvarnabhumi</button>
        </div>
        <div className="d-flex gap-1">
          <button type="button" className="btn btn-light btn-sm" onClick={() => props.onMapLayerChange(mapLayer === 'satellite' ? 'default' : 'satellite')}>
            {mapLayer === 'satellite' ? 'Street map' : 'Satellite'}
          </button>
          <button type="button" className="btn btn-light btn-sm" aria-pressed={showObstacles} onClick={props.onToggleObstacles}>Obstacles</button>
        </div>
      </div>
    </div>
  )
}
