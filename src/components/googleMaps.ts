type Point = { lat: number; lng: number }
type Listener = { remove(): void }
type ClickEvent = { latLng?: { lat(): number; lng(): number } }
type Overlay = { setMap(map: null): void; addListener(name: 'click', callback: () => void): Listener }
type MarkerIcon = { path: string; fillColor: string; fillOpacity: number; scale: number; strokeColor: string; strokeWeight: number }
export type MapInstance = {
  fitBounds(bounds: { north: number; south: number; east: number; west: number }, padding: number): void
  setCenter(point: Point): void
  setZoom(zoom: number): void
  setMapTypeId(type: 'roadmap' | 'satellite'): void
  setOptions(options: { draggableCursor: string | null }): void
  addListener(name: 'click' | 'rightclick', callback: (event: ClickEvent) => void): Listener
}
export type MapsApi = {
  Map: new (container: HTMLElement, options: { center: Point; zoom: number; disableDefaultUI: boolean; zoomControl: boolean }) => MapInstance
  Polyline: new (options: {
    map: MapInstance; path: Point[]; strokeColor: string; strokeWeight: number; zIndex?: number;
    strokeOpacity?: number; clickable?: boolean;
    icons?: { icon: { path: string; strokeColor: string; strokeOpacity: number; scale: number }; offset: string; repeat: string }[];
  }) => Overlay
  Marker: new (options: { map: MapInstance; position: Point; title: string; clickable?: boolean; label?: string; zIndex?: number; icon?: MarkerIcon }) => Overlay
}
let mapsPromise: Promise<MapsApi> | undefined

export function loadGoogleMaps() {
  mapsPromise ??= (async () => {
    const response = await fetch('/api/maps-config')
    if (!response.ok) throw new Error('Google Maps configuration is unavailable.')
    const { apiKey } = await response.json() as { apiKey?: string }
    if (!apiKey) throw new Error('Set GOOGLE_MAPS_API in the backend environment.')
    return new Promise<MapsApi>((resolve, reject) => {
      const host = window as Window & {
        google?: { maps: {
          importLibrary(name: 'maps'): Promise<Omit<MapsApi, 'Marker'>>
          importLibrary(name: 'marker'): Promise<Pick<MapsApi, 'Marker'>>
        } }
        gm_authFailure?: () => void
        accessPathGoogleMapsReady?: () => void
      }
      const script = document.createElement('script')
      const timeout = window.setTimeout(() => reject(new Error('Google Maps took too long to load.')), 15_000)
      const query = new URLSearchParams({
        key: apiKey,
        language: 'en',
        region: 'TH',
        loading: 'async',
        callback: 'accessPathGoogleMapsReady',
        v: 'weekly',
      })
      host.gm_authFailure = () => window.dispatchEvent(new Event('accesspath-maps-auth-failed'))
      script.src = `https://maps.googleapis.com/maps/api/js?${query}`
      script.async = true
      host.accessPathGoogleMapsReady = () => {
        delete host.accessPathGoogleMapsReady
        const maps = host.google?.maps
        if (!maps) {
          window.clearTimeout(timeout)
          reject(new Error('Google Maps could not initialize.'))
          return
        }
        void Promise.all([maps.importLibrary('maps'), maps.importLibrary('marker')])
          .then(([mapApi, markerApi]) => resolve({ ...mapApi, ...markerApi }),
            () => reject(new Error('Google Maps could not initialize.')))
          .finally(() => window.clearTimeout(timeout))
      }
      script.onerror = () => {
        window.clearTimeout(timeout)
        reject(new Error('Google Maps could not load.'))
      }
      document.head.append(script)
    })
  })()
  return mapsPromise
}

