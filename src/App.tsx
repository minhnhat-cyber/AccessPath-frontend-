import { campusAlerts } from './engine/campusAlerts'
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import {
  CAMPUSES,
  NEEDS_PROFILES,
} from './data/campuses'
import {
  computeTrust,
  evaluateAndRankRoutes,
  findDuplicateObstacle,
  IMPACT_LABELS,
  haversineMeters,
  pointToPolylineDistance,
  countOffRouteReadings,
} from './engine/routeEvaluator'
import { routeHints, visibleHints } from './engine/osmRouteHints'
import { useVoiceGuidance } from './hooks/useVoiceGuidance'
import { useLiveRoutes } from './hooks/useLiveRoutes'
import { mergeRemote, useObstacleDatabase } from './hooks/useObstacleDatabase'
import { computeThailandBbox, useOsmAccessibility } from './hooks/useOsmAccessibility'
import { usePassages } from './hooks/usePassages'
import { automaticDetour, needsReview } from './engine/navigation'
import type { Account } from './components/AccountPanel'
import { GoogleMapCanvas } from './components/GoogleMapCanvas'
import type { MapLayerType } from './components/MapCanvas'
import { SearchOverlay } from './components/SearchOverlay'
import { DirectionsPanel } from './components/DirectionsPanel'
import { NavigationPanel } from './components/NavigationPanel'
import { ObstacleDetailCard } from './components/ObstacleDetailCard'
import { ReportModal } from './components/ReportModal'
import { SideDrawer } from './components/SideDrawer'
import type {
  CampusId,
  LatLng,
  NeedsGroupId,
  NewObstacleSubmission,
  Obstacle,
  Place,
} from './types/accesspath'
import './App.css'

const STORAGE_KEY = 'accesspath-v2-obstacles'
const REPORTER_STORAGE_KEY = 'accesspath-local-reporter-id'
function loadReporterId() {
  try {
    const previous = window.localStorage.getItem(REPORTER_STORAGE_KEY)
    if (previous) return previous
    const id = `browser-${crypto.randomUUID()}`
    window.localStorage.setItem(REPORTER_STORAGE_KEY, id)
    return id
  } catch {
    return 'accesspath-local-reporter'
  }
}
const LOCAL_REPORTER_ID = loadReporterId()
const isLocalReporter = (id: string) => id === LOCAL_REPORTER_ID || id === 'accesspath-local-reporter' || /^u-(?:self|merge|current)-/.test(id)
function normalizeLegacyDate(value: string) {
  const parsed = Date.parse(value.replace(/ Just now$/, ''))
  return new Date(Number.isFinite(parsed) ? parsed : 0).toISOString()
}
const LEGACY_SAMPLE_OBSTACLE_IDS = new Set([
  'obs-hm-1', 'obs-hm-2', 'obs-hm-3', 'obs-hm-4', 'obs-hm-5', 'obs-hm-6',
  'obs-sv-1', 'obs-sv-2', 'obs-sv-3',
])

function loadStoredObstacles(): Obstacle[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as Obstacle[]
    if (!Array.isArray(parsed)) return []
    return parsed.flatMap((obstacle) => {
      const seeded = LEGACY_SAMPLE_OBSTACLE_IDS.has(obstacle.id)
      const reports = obstacle.reports
        .filter(({ reporterId }) => !seeded || isLocalReporter(reporterId))
        .map((report) => ({ ...report, timestamp: normalizeLegacyDate(report.timestamp),
          reporterId: isLocalReporter(report.reporterId) ? LOCAL_REPORTER_ID : report.reporterId }))
      if (seeded && !reports.length) return []
      return [{ ...obstacle, reports, updatedAt: normalizeLegacyDate(obstacle.updatedAt), adminVerified: !seeded && obstacle.adminVerified }]
    })
  } catch {
    return []
  }
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const [mapLayer, setMapLayer] = useState<MapLayerType>('default')
  const [campus, setCampus] = useState<CampusId>('huamak')
  const { passages, now, notice, submit: submitPassage } = usePassages(campus)
  const [section, setSection] = useState<LatLng[] | null>(null)
  const [savingSection, setSavingSection] = useState(false)
  const [sectionError, setSectionError] = useState('')
  const [preferCoverage, setPreferCoverage] = useState(false)
  const [needsGroup, setNeedsGroup] = useState<NeedsGroupId>('wheelchair')

  const [voiceDestination, setVoiceDestination] = useState('')
  const [originId, setOriginId] = useState('')
  const [destinationId, setDestinationId] = useState('')
  const [routePins, setRoutePins] = useState<Place[]>([])
  const [googlePlaces, setGooglePlaces] = useState<Place[]>([])
  const routePlaces = useMemo(() => [...googlePlaces, ...routePins], [googlePlaces, routePins])

  const [obstacles, setObstacles] = useState<Obstacle[]>(loadStoredObstacles)
  const [account, setAccount] = useState<Account | null>(null)
  const confirmationProfile = NEEDS_PROFILES.find(p => p.id === account?.accessibilityGroup)?.label ?? 'Choose in Account'
  const obstacleSyncStatus = useObstacleDatabase(obstacles, setObstacles, account?.id, isLocalReporter)
  useEffect(() => {
    const request = new AbortController()
    void fetch('/api/account', { signal: request.signal }).then((response) => response.json())
      .then(({ account }) => { if (!request.signal.aborted) setAccount(account ?? null) })
      .catch(() => {})
    return () => request.abort()
  }, [])
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<string>('all')
  const [showObstacles, setShowObstacles] = useState<boolean>(true)

  const [showTraffy, setShowTraffy] = useState(false)
  const [campusFocus, setCampusFocus] = useState(0)
  const [location, setLocation] = useState<LatLng | null>(null)
  const [locating, setLocating] = useState(false)
  const locationRequest = useRef(0)

  const [pinTarget, setPinTarget] = useState<'origin' | 'destination' | null>(null)
  const [directionsOpen, setDirectionsOpen] = useState<boolean>(false)
  const [compareValhalla, setCompareValhalla] = useState(false)
  const [panelCollapsed, setPanelCollapsed] = useState<boolean>(false)
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null)

  const [selectedObstacleId, setSelectedObstacleId] = useState<string | null>(null)
  const [selectedPlace, setSelectedPlace] = useState<Place | null>(null)
  const [detailFeedback, setDetailFeedback] = useState<string | null>(null)

  // Turn-by-turn navigation state
  const [approvedRisk, setApprovedRisk] = useState(false)
  const [navigating, setNavigating] = useState<boolean>(false)
  const [navStepIndex, setNavStepIndex] = useState<number>(0)
  const [deviationReadings, setDeviationReadings] = useState<number>(0)
  const [dismissedPromptIds, setDismissedPromptIds] = useState<string[]>([])
  const [gpsPosition, setGpsPosition] = useState<LatLng | null>(null)
  const [gpsStatus, setGpsStatus] = useState('')
  const [rerouteOrigin, setRerouteOrigin] = useState<Place | null>(null)

  // Report modal + click-on-map picker
  const [reportOpen, setReportOpen] = useState<boolean>(false)
  const [pickLocationMode, setPickLocationMode] = useState<boolean>(false)
  const [reportCoords, setReportCoords] = useState<LatLng>(CAMPUSES.huamak.center)
  const [reportLocationName, setReportLocationName] = useState<string>('Assumption University, Hua Mak')

  // Side drawer & toast
  const [drawerState, setDrawerState] = useState<{ open: boolean; tab: 'menu' | 'reports' | 'layers' | 'account' }>({
    open: false,
    tab: 'menu',
  })
  const [toast, setToast] = useState<string | null>(null)
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  )

  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  const voice = useVoiceGuidance()
  const speakGpsUpdate = useEffectEvent((text: string) => voice.speak(text))

  // Sync Bootstrap color theme on <html>
  useEffect(() => {
    document.documentElement.setAttribute('data-bs-theme', theme)
  }, [theme])

  // Persist obstacles locally
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(obstacles))
    } catch {
      // Ignore storage quota issues when local persistence is unavailable.
    }
  }, [obstacles])

  const showToast = useCallback((msg: string) => {
    setToast(msg)
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 4500)
    return () => window.clearTimeout(timer)
  }, [toast])

  // Candidate routes & v2 Challenge -> Trust evaluation
  const origin = rerouteOrigin ?? routePlaces.find((place) => place.id === originId)
  const destination = routePlaces.find((place) => place.id === destinationId)
  const baseRoutes = useLiveRoutes(directionsOpen || navigating, origin, destination, needsGroup)
  const comparison = useLiveRoutes(directionsOpen && !navigating && compareValhalla,
    origin, destination, needsGroup, undefined, true)
  const comparisonRoute = comparison.routes[0]
  const baseline = useMemo(
    () => evaluateAndRankRoutes(baseRoutes.routes, obstacles, needsGroup, false, { now }),
    [baseRoutes.routes, obstacles, needsGroup, now],
  )
  const blockedCoordinates = baseline.allRoutesHaveImpassable
    ? [...new Map(baseline.routes.flatMap((route) => route.matchedObstacles)
      .filter(({ challenge }) => challenge === 'impassable')
      .map(({ obstacle }) => [obstacle.id, obstacle.coords])).values()]
    : []
  const avoidance = useLiveRoutes((directionsOpen || navigating) && blockedCoordinates.length > 0,
    origin, destination, needsGroup, blockedCoordinates)
  const candidates = useMemo(() => [...baseRoutes.routes, ...avoidance.routes], [baseRoutes.routes, avoidance.routes])
  const evaluation = useMemo(
    () => evaluateAndRankRoutes(candidates, obstacles, needsGroup, true, { passages, now, preferCoverage }),
    [candidates, obstacles, needsGroup, passages, now, preferCoverage]
  )
  const sessionFallbackEvaluation = useMemo(
    () =>
      baseRoutes.lastGoodRoutes.length > 0
        ? evaluateAndRankRoutes(baseRoutes.lastGoodRoutes, obstacles, needsGroup, false, { passages, now, preferCoverage })
        : null,
    [baseRoutes.lastGoodRoutes, obstacles, needsGroup, passages, now, preferCoverage]
  )
  const sessionFallbackRoute = sessionFallbackEvaluation?.routes[0] ?? null

  // Keep selectedRouteId valid and default to highest-ranked route
  const effectiveRouteId = useMemo(() => {
    if (navigating) return selectedRouteId
    if (selectedRouteId && evaluation.routes.some((r) => r.id === selectedRouteId)) {
      return selectedRouteId
    }
    return evaluation.routes[0]?.id ?? null
  }, [evaluation.routes, selectedRouteId, navigating])

  const activeRoute = useMemo(
    () => evaluation.routes.find((r) => r.id === effectiveRouteId) ?? null,
    [evaluation.routes, effectiveRouteId]
  )

  // Never inherit the first candidate when a live route disappears.
  const pauseNavigation = useEffectEvent(() => pauseForReview('Route changed. Review the available options before restarting.'))
  useEffect(() => {
    if (navigating && (!activeRoute?.steps.length || (!approvedRisk && needsReview(activeRoute)))) pauseNavigation()
  }, [navigating, activeRoute, approvedRisk])

  // Layer filters affect markers only. Ranking always uses all obstacles.
  const visibleObstacles = useMemo(() => {
    return obstacles.filter((obs) => !obs.id.startsWith('test-algorithm-')
      && computeTrust(obs, needsGroup).status !== 'removed'
      && (activeCategoryFilter === 'all' || obs.type === activeCategoryFilter))
  }, [obstacles, activeCategoryFilter, needsGroup])

  const selectedObstacle = useMemo(
    () => obstacles.find((obs) => obs.id === selectedObstacleId) ?? null,
    [obstacles, selectedObstacleId]
  )

  // Active confirmation prompt obstacle during navigation
  const navPromptObstacleId = useMemo(() => {
    if (!navigating || !activeRoute || !gpsPosition) return null
    const candidate = activeRoute.matchedObstacles.find(
      (m) => !dismissedPromptIds.includes(m.obstacle.id)
        && haversineMeters(gpsPosition, m.obstacle.coords) <= 25
    )
    return candidate ? candidate.obstacle.id : null
  }, [navigating, activeRoute, gpsPosition, dismissedPromptIds])
  useEffect(() => {
    if (navPromptObstacleId && navigator.vibrate) navigator.vibrate(140)
  }, [navPromptObstacleId])

  const activePolyline = activeRoute?.polyline
  const autoHints = Boolean((directionsOpen || navigating) && activePolyline?.length)
  const routeBbox = useMemo(() => computeThailandBbox(activePolyline), [activePolyline])
  const osm = useOsmAccessibility(campus, autoHints, routeBbox)
  const localPaths = useOsmAccessibility(campus, true, routeBbox, true)
  const mappedAlerts = useMemo(() => activePolyline && localPaths.features
    ? campusAlerts(localPaths.features, activePolyline, needsGroup) : [],
    [localPaths.features, activePolyline, needsGroup])
  const announced = useRef(new Set<string>())
  const warnNearby = useEffectEvent((point: LatLng) => {
    if (!activeRoute || !voice.enabled || !voice.supported || navStepIndex >= activeRoute.steps.length) return
    const warn = (id: string, coords: LatLng, message: string) => {
      if (announced.current.has(id) || haversineMeters(point, coords) > 30) return
      announced.current.add(id)
      voice.speak(message, false, true)
    }
    for (const { obstacle, challenge } of activeRoute.matchedObstacles) {
      if (challenge !== 'passable') warn('report/' + obstacle.id, obstacle.coords,
        'Caution. Reported obstacle nearby. ' + obstacle.title)
    }
    for (const alert of mappedAlerts) {
      warn('map/' + alert.id, alert.coords, 'Caution. The campus map indicates ' + alert.label + ' nearby.')
    }
  })
  useEffect(() => {
    if (navigating && gpsPosition && activePolyline && pointToPolylineDistance(gpsPosition, activePolyline).distance <= 25)
      warnNearby(gpsPosition)
  }, [navigating, gpsPosition, activePolyline, mappedAlerts, activeRoute, voice.enabled])
  const advanceAtGpsPoint = useEffectEvent((point: LatLng) => {
    const current = activeRoute?.steps[navStepIndex]
    const next = activeRoute?.steps[navStepIndex + 1]
    if (!current || !next || haversineMeters(point, next.coords) > 12
      || haversineMeters(current.coords, next.coords) < 12) return
    setNavStepIndex(navStepIndex + 1)
    voice.speak(next.instruction, false, true)
  })
  useEffect(() => {
    if (!navigating || !activePolyline || !navigator.geolocation) return
    let consecutive = 0
    const watch = navigator.geolocation.watchPosition(({ coords }) => {
      if (document.visibilityState !== 'visible') {
        consecutive = 0
        return
      }
      if (coords.accuracy > 25) {
        consecutive = 0
        setGpsPosition(null)
        setDeviationReadings(0)
        setGpsStatus('Waiting for a more accurate GPS reading.')
        return
      }
      const point: LatLng = [coords.latitude, coords.longitude]
      setGpsPosition(point)
      setGpsStatus('')
      const distance = pointToPolylineDistance(point, activePolyline).distance
      const nextConsecutive = countOffRouteReadings(consecutive, distance, coords.accuracy)
      if (consecutive < 3 && nextConsecutive === 3) {
        speakGpsUpdate('You are off the selected route. Recalculate from your current location.')
      }
      consecutive = nextConsecutive
      setDeviationReadings(consecutive)
      if (distance <= 25) advanceAtGpsPoint(point)
    }, () => {
      consecutive = 0
      setGpsPosition(null)
      setDeviationReadings(0)
      setGpsStatus('Location unavailable. You can follow the steps manually.')
    }, { enableHighAccuracy: true, maximumAge: 0 })
    return () => navigator.geolocation.clearWatch(watch)
  }, [activePolyline, navigating])

  const isDeviated = deviationReadings >= 3
  const hints = useMemo(() => autoHints && activePolyline
    ? routeHints(activePolyline, needsGroup, [...(osm.access ?? []), ...(osm.paths ?? []), ...(localPaths.features ?? [])])
    : [], [autoHints, activePolyline, needsGroup, osm.access, osm.paths, localPaths.features])
  const gpsMatch = navigating && gpsPosition && activePolyline
    ? pointToPolylineDistance(gpsPosition, activePolyline) : undefined
  const progress = gpsMatch && gpsMatch.distance <= 20 ? gpsMatch.progress : 0
  const nearby = useMemo(() => isDeviated && navigating ? [] : visibleHints(hints, progress),
    [hints, progress, isDeviated, navigating])
  const mapHints = useMemo(() => {
    if (navigating || (!osm.enabled && !localPaths.enabled)) return nearby
    const live = osm.enabled ? osm.features : undefined
    if (!localPaths.enabled || !localPaths.features) return live
    const ids = new Set(live?.map(f => f.id))
    return [...(live ?? []), ...localPaths.features.filter(f => !ids.has(f.id))]
  }, [navigating, nearby, osm.enabled, osm.features, localPaths.enabled, localPaths.features])
  const hintText = nearby.length ? 'Near route (unverified). From start: ' + nearby.map(h =>
    h.markerNumber + '. ' + h.name + ' [' + (h.source ?? 'osm').toUpperCase() + ']' + ' (~' + Math.round(h.progress) + ' m)').join(' · ') : ''
  const nextHint = nearby[0]
  const navHint = nextHint && !gpsMatch
    ? nextHint.name + ' near route (~' + Math.round(nextHint.progress) + ' m from start) · unverified'
    : nextHint && gpsMatch && gpsMatch.distance <= 20 && nextHint.progress - progress <= 80
      ? nextHint.name + ' nearby · unverified' : ''

  function handleToggleTheme() {
    setTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light'
      setMapLayer((currentLayer) =>
        currentLayer === 'satellite' ? 'satellite' : next === 'dark' ? 'dark' : 'default'
      )
      return next
    })
  }

  function handleMapLayerChange(nextLayer: MapLayerType) {
    setMapLayer(nextLayer)
    if (nextLayer === 'dark') setTheme('dark')
    if (nextLayer === 'default') setTheme('light')
  }

  function clearLocation() {
    locationRequest.current++
    setLocating(false)
    setLocation(null)
  }

  function locate() {
    if (!navigator.geolocation) return showToast('Location is unavailable on this device.')
    const request = ++locationRequest.current
    setLocating(true)
    setLocation(null)
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (request !== locationRequest.current) return
      setLocating(false)
      setSelectedPlace(null)
      setSelectedObstacleId(null)
      setLocation([coords.latitude, coords.longitude])
      showToast(`Approximate location · accuracy ${Math.ceil(coords.accuracy)} m`)
    }, () => {
      if (request !== locationRequest.current) return
      setLocating(false)
      showToast('Could not locate you. Check location permissions and try again.')
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 })
  }

  function handleSwitchCampus(nextCampus: CampusId) {
    clearLocation()
    setCampusFocus(value => value + 1)
    setSection(null)
    setRerouteOrigin(null)
    setGpsPosition(null)
    setCampus(nextCampus)
    setSelectedObstacleId(null)
    setSelectedPlace(null)
    setNavigating(false)
    setDeviationReadings(0)
    setSelectedRouteId(null)
    setOriginId('')
    setDestinationId('')
    showToast(`Switched to ${CAMPUSES[nextCampus].name} (${CAMPUSES[nextCampus].province})`)
  }

  function handleNeedsGroupChange(group: NeedsGroupId) {
    setNeedsGroup(group)
    setSelectedRouteId(null) // Auto-select newly recommended route for the new group
    setDetailFeedback(null)
  }

  function handleOpenDirections(destinationPlace?: Place) {
    setVoiceDestination('')
    clearLocation()
    setToast(null)
    setRerouteOrigin(null)
    if (destinationPlace) {
      if (destinationPlace.campus !== campus) {
        setCampus(destinationPlace.campus)
        setOriginId('')
      }
      if (originId === destinationPlace.id) setOriginId('')
      setDestinationId(destinationPlace.id)
    }
    setSelectedPlace(null)
    setSelectedObstacleId(null)
    setDirectionsOpen(true)
    setPanelCollapsed(false)
    setSelectedRouteId(null)
  }

  function handleSelectPlace(place: Place) {
    clearLocation()
    if (place.campus !== campus) setCampus(place.campus)
    setSelectedObstacleId(null)
    setSelectedPlace(place)
    setDetailFeedback(null)
  }

  function handleSelectObstacle(obstacleId: string) {
    clearLocation()
    setSelectedPlace(null)
    setSelectedObstacleId(obstacleId)
    setDetailFeedback(null)
  }

  function handleStartNavigation() {
    if (!activeRoute?.steps.length) return
    if (needsReview(activeRoute) && !window.confirm(
      `${activeRoute.name} has ${activeRoute.impassableConfirmed + activeRoute.impassableUnverified} reported blockers and is ${activeRoute.lengthRatio.toFixed(2)}× the shortest route. ${activeRoute.explanation} Start anyway?`
    )) return
    setToast(null)
    setApprovedRisk(needsReview(activeRoute))
    setSelectedRouteId(activeRoute.id)
    setNavigating(true)
    setGpsStatus(navigator.geolocation ? 'Waiting for GPS…' : 'Location unavailable. You can follow the steps manually.')
    setNavStepIndex(0)
    setDeviationReadings(0)
    setDismissedPromptIds([])
    setSelectedObstacleId(null)
    setSelectedPlace(null)

    announced.current.clear()
    const reports = activeRoute.matchedObstacles.filter(m => m.challenge !== 'passable').length
    const reportNote = reports + ' reported obstacle' + (reports === 1 ? '' : 's') + '. ' +
      (obstacleSyncStatus === 'connected' ? '' : 'Reports may be incomplete. ')
    const mapNote = localPaths.features?.length
      ? mappedAlerts.length + ' potential mapped barrier' + (mappedAlerts.length === 1 ? '' : 's') + ' near this route.'
      : 'Campus map data unavailable.'
    voice.speak('Starting navigation via ' + activeRoute.name + '. ' + reportNote + mapNote + ' Access is unverified.')
    const firstStep = activeRoute.steps[0]
    if (firstStep) voice.speak(firstStep.instruction, false, true)
  }

  function handleNextStep() {
    if (!activeRoute) return
    const next = navStepIndex + 1
    setNavStepIndex(next)
    if (next < activeRoute.steps.length) {
      voice.speak(activeRoute.steps[next].instruction)
    } else {
      voice.speak('You have arrived at your destination.')
    }
  }

  function handlePrevStep() {
    if (!activeRoute || navStepIndex === 0) return
    const prev = navStepIndex - 1
    setNavStepIndex(prev)
    voice.speak(activeRoute.steps[prev].instruction)
  }

  function pauseForReview(message: string) {
    voice.stop()
    setNavigating(false)
    setDirectionsOpen(true)
    setPanelCollapsed(false)
    setGpsPosition(null)
    showToast(message)
    voice.speak(message)
  }

  function handleExitNavigation() {
    voice.stop()
    setNavigating(false)
    setDeviationReadings(0)
    setGpsPosition(null)
    setRerouteOrigin(null)
  }

  function handleRecalculateFromDeviation() {
    if (!gpsPosition) return
    setRerouteOrigin({ id: `gps-${Date.now()}`, campus, name: 'Current location',
      shortName: 'Current location', subtitle: '', category: 'landmark', coords: gpsPosition })
    setNavigating(false)
    setSelectedRouteId(null)
    setNavStepIndex(0)
    setDeviationReadings(0)
    setGpsPosition(null)
  }

  function requireAccount() {
    if (account) return account
    setDrawerState({ open: true, tab: 'account' })
    showToast('Sign in to submit or confirm a report.')
    return null
  }

  async function changeObstacle(id: string, action: 'still_there' | 'cleared' | 'verify' | 'archive') {
    const voter = requireAccount()
    if (!voter) return false
    if ((action === 'still_there' || action === 'cleared') && !voter.accessibilityGroup) {
      setDrawerState({ open: true, tab: 'account' })
      showToast('Choose your confirmation profile first.')
      return false
    }
    try {
      const response = await fetch('/api/obstacles', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action }),
      })
      const result = await response.json() as { obstacle?: Obstacle; error?: string }
      if (!response.ok || !result.obstacle) throw new Error(result.error ?? 'Update unavailable.')
      const saved = result.obstacle
      setObstacles((current) => mergeRemote(current, [saved]))
      setDetailFeedback('Update saved.')
      return true
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Update unavailable.'
      setDetailFeedback(message)
      showToast(message)
      return false
    }
  }

  async function handleConfirmObstacleStatus(id: string, response: 'still_there' | 'cleared' | 'not_sure') {
    if (response === 'not_sure' || await changeObstacle(id, response)) {
      setDismissedPromptIds((previous) => [...previous, id])
    }
  }

  function handleCannotPassHere() {
    if (!activeRoute) return
    const reporter = requireAccount()
    if (!reporter) return
    if (!gpsPosition) {
      setSelectedRouteId(null)
      pauseForReview('Choose the blocked location before continuing.')
      setDirectionsOpen(false)
      setPickLocationMode(true)
      showToast('Select the blocked location on the map to report it.')
      return
    }
    const coords = gpsPosition

    const existingDup = findDuplicateObstacle(
      coords,
      'Sidewalk obstruction / vendor',
      obstacles.filter((o) => o.campus === campus && !o.archived)
    )

    const newReportEntry = {
      id: `rep-${crypto.randomUUID()}`,
      reporterId: reporter.id,
      reporterName: reporter.name,
      reporterGroup: reporter.accessibilityGroup,
      reportedGroups: [needsGroup],
      timestamp: new Date().toISOString(),
      impacts: {
        wheelchair: needsGroup === 'wheelchair' ? ('impassable' as const) : ('passable' as const),
        vision: needsGroup === 'vision' ? ('impassable' as const) : ('passable' as const),
        mobility: needsGroup === 'mobility' ? ('impassable' as const) : ('passable' as const),
      },
      description: 'Reported as impassable during navigation.',
    }

    let nextObstacles: Obstacle[]
    if (existingDup) {
      nextObstacles = obstacles.map((obs) =>
        obs.id === existingDup.obstacle.id
          ? {
              ...obs,

              reports: [newReportEntry, ...obs.reports],
              updatedAt: new Date().toISOString(),
            }
          : obs
      )
    } else {
      const created: Obstacle = {
        id: `obs-live-${crypto.randomUUID()}`,
        campus,
        title: `Blocked path reported on ${activeRoute.name}`,
        locationName: CAMPUSES[campus].name,
        coords,
        type: 'Sidewalk obstruction / vendor',
        duration: 'temporary',
        tags: [],
        reports: [newReportEntry],
        stillThereCount: 0,
        clearedCount: 0,
        clearedByGroups: [],
        adminVerified: false,
        updatedAt: new Date().toISOString(),
      }
      nextObstacles = [created, ...obstacles]
    }

    setObstacles(nextObstacles)

    // Re-evaluate immediately using v2 engine (Step 2 -> Step 5 ORS avoidance!)
    // Old avoidance geometry predates this report. Only consider current base routes.
    const reEval = evaluateAndRankRoutes(baseRoutes.routes, nextObstacles, needsGroup, false, { passages, now, preferCoverage })
    const bestNew = automaticDetour(reEval, activeRoute.id)

    if (bestNew) {
      setApprovedRisk(false)
      setSelectedRouteId(bestNew.id)
      setNavStepIndex(0)
      setDeviationReadings(0)
      const msg = `Rerouted to ${bestNew.name} (${bestNew.durationMinutes} min) to avoid reported blockage.`
      showToast(msg)
      voice.speak(`Blockage reported. ${msg}`)
    } else {
      pauseForReview('Blockage recorded. Guidance paused. Review the options before continuing.')
    }
  }

  function handleOpenReport(coords?: LatLng, locationLabel?: string) {
    if (!requireAccount()) return
    clearLocation()
    if (!coords) {
      setPickLocationMode(true)
      return
    }
    setReportCoords(coords)
    setReportLocationName(locationLabel ?? 'Selected point')
    setPickLocationMode(false)
    setReportOpen(true)
  }

  function handleSubmitNewObstacle(sub: NewObstacleSubmission) {
    const reporter = requireAccount()
    if (!reporter) return
    const effectiveDuration = reporter.role === 'admin' ? sub.duration : 'temporary'
    const newObstacle: Obstacle = {
      id: `obs-${crypto.randomUUID()}`,
      campus: sub.campus,
      title: sub.title,
      locationName: sub.locationName,
      coords: sub.coords,
      type: sub.type,
      duration: effectiveDuration,
      ...(sub.pathContext ? { pathContext: sub.pathContext } : {}),
      tags: sub.tags,
      adminVerified: false,
      stillThereCount: 0,
      clearedCount: 0,
      clearedByGroups: [],
      updatedAt: new Date().toISOString(),
      reports: [
        {
          id: `rep-${crypto.randomUUID()}`,
          reporterId: reporter.id,
          reporterName: reporter.name,
          reporterGroup: reporter.accessibilityGroup,
          timestamp: new Date().toISOString(),
          impacts: sub.impacts,
          description: sub.description,
          photo: sub.photo,
        },
      ],
    }

    setObstacles((prev) => [newObstacle, ...prev])
    setReportOpen(false)
    setSelectedObstacleId(newObstacle.id)
    setSelectedRouteId(null)
    const durationNote =
      sub.duration === 'permanent' && effectiveDuration === 'temporary'
        ? ' Stored as temporary until confirmed by admin or ≥ 2 reporters.'
        : ''
    showToast(
      `Obstacle reported (${IMPACT_LABELS[sub.impacts[needsGroup]]} for ${needsGroup}).${durationNote} Routes re-evaluated.`
    )
  }

  function handleMergeDuplicateObstacle(target: Obstacle, sub: NewObstacleSubmission) {
    const reporter = requireAccount()
    if (!reporter) return
    const targetId = target.id
    setObstacles((prev) =>
      (prev.some(({ id }) => id === targetId) ? prev : [target, ...prev]).map((obs) => {
        if (obs.id !== targetId) return obs
        const mergedTags = Array.from(new Set([...obs.tags, ...sub.tags]))
        const updatedReports = [
          {
            id: `rep-${crypto.randomUUID()}`,
            reporterId: reporter.id,
            reporterName: reporter.name,
            reporterGroup: reporter.accessibilityGroup,
            timestamp: new Date().toISOString(),
            impacts: sub.impacts,
            description: sub.description,
            photo: sub.photo,
          },
          ...obs.reports,
        ]
        const distinctReporterCount = new Set(
          updatedReports.filter((r) => !r.inactive && !('stale' in r && r.stale)).map((r) => r.reporterId)
        ).size
        const nextDuration =
          sub.duration === 'permanent' && (reporter.role === 'admin' || distinctReporterCount >= 2)
            ? 'permanent'
            : obs.duration
        return {
          ...obs,
          duration: nextDuration,
          ...(sub.pathContext ? { pathContext: sub.pathContext } : {}),
          reopenFrom: target.archived ? target.updatedAt : undefined,
          tags: mergedTags,
          expired: false,

          updatedAt: new Date().toISOString(),
          reports: updatedReports,
        }
      })
    )
    setReportOpen(false)
    setSelectedObstacleId(targetId)
    setSelectedRouteId(null)
    showToast('Report added to the existing obstacle.')
  }

  async function saveSection() {
    if (!section || section.length !== 2 || !account?.accessibilityGroup || savingSection) return
    setSavingSection(true)
    try {
      await submitPassage(section[0], section[1], account.accessibilityGroup)
      setSection(null)
      showToast('Section reported. Passage coverage will refresh.')
    } catch (error) {
      setSectionError(error instanceof Error ? error.message : 'Could not report this section.')
    } finally {
      setSavingSection(false)
    }
  }

  function selectRoutePin(coords: LatLng) {
    if (!pinTarget) return
    const [lat, lng] = coords.map(value => value.toFixed(6))
    const id = `pin-${campus}-${lat}-${lng}`
    const name = `Map pin (${lat}, ${lng})`
    setRoutePins(previous => [
      ...previous.filter(place => place.id !== id && (place.id === originId || place.id === destinationId)),
      { id, name, shortName: 'Map pin', subtitle: '', coords, campus, category: 'landmark' },
    ])
    if (pinTarget === 'origin') {
      setRerouteOrigin(null)
      setOriginId(id)
    } else {
      setDestinationId(id)
    }
    setSelectedRouteId(null)
    setPinTarget(null)
  }

  const isPicking = Boolean(pinTarget || pickLocationMode || section)
  const sidebarVisibleDesktop = directionsOpen && !panelCollapsed && !navigating && !isPicking

  return (
    <div
      className={`gm-app-root theme-${theme}`}
      data-picking-route={Boolean(pinTarget)}
      data-sidebar-open={sidebarVisibleDesktop ? 'true' : 'false'}
      data-screen={navigating ? 'navigation' : directionsOpen ? 'directions' : 'map'}
    >
      <a className="visually-hidden-focusable gm-skip-link" href="#main-interactive-ui">
        Skip to route planner
      </a>

      <GoogleMapCanvas
        campus={campus}
        theme={theme}
        mapLayer={mapLayer}
        campusFocus={campusFocus}
        location={navigating ? gpsPosition : location}
        showTraffy={showTraffy}
        osmFeatures={isPicking ? undefined : mapHints}
        onOsmSelect={feature => {
          if (navigating || isPicking) return
          if (feature.markerNumber) {
            setPanelCollapsed(false)
            showToast(feature.name + ' near route · unverified')
            return
          }
          if (localPaths.enabled && localPaths.features?.includes(feature)) {
            osm.clear()
            localPaths.select(feature)
          } else {
            localPaths.clear()
            osm.select(feature)
          }
          setDrawerState({ open: true, tab: 'layers' })
        }}
        places={routePlaces.filter(place => directionsOpen && (place.id === origin?.id || place.id === destination?.id))}
        obstacles={visibleObstacles}
        needsGroup={needsGroup}
        routes={evaluation.routes}
        comparisonPath={comparisonRoute?.polyline}
        selectedRouteId={effectiveRouteId}
        selectedObstacleId={selectedObstacleId}
        activePlaceId={selectedPlace?.id ?? null}
        directionsOpen={directionsOpen || navigating}
        navigating={navigating}
        navStepIndex={navStepIndex}
        navDeviated={isDeviated}
        pickLocationMode={isPicking}
        customPickerPrompt={Boolean(section || pinTarget)}
        pickedCoords={section ? section.at(-1) ?? null : reportOpen ? reportCoords : null}
        showObstacles={showObstacles}
        onSelectRoute={(id) => { if (!navigating && !isPicking) setSelectedRouteId(id) }}
        onSelectObstacle={(id) => { if (!isPicking && !navigating) handleSelectObstacle(id) }}
        onSelectPlace={(place) => { if (!isPicking && !navigating) handleSelectPlace(place) }}
        onPickCoords={(coords) => {
          if (pinTarget) {
            selectRoutePin(coords)
            return
          }
          if (!requireAccount()) return
          if (section) {
            if (section.length < 2) setSection([...section, coords])
            return
          }
          setReportCoords(coords)
          setReportLocationName(`Selected point (${coords[0].toFixed(4)}, ${coords[1].toFixed(4)})`)
          setPickLocationMode(false)
          setReportOpen(true)
        }}
        onOpenReportAt={(coords, label) => { if (!isPicking && !navigating) handleOpenReport(coords, label) }}
      />

      {(osm.enabled || localPaths.enabled || navigating || nearby.length > 0) && <a className="ap-osm-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
        © OpenStreetMap contributors
      </a>}

      {/* Top-level Offline Network Status Banner */}
      {!isOnline && !directionsOpen && !section && !pickLocationMode && (
        <div className="gm-network-banner shadow-sm" role="alert">
          Offline — live routing &amp; syncing paused. Loaded session directions and local reports remain available.
        </div>
      )}

      {pinTarget && <section className="gm-section-picker shadow" aria-label="Choose a route point">
        <p className="mb-2" role="status">Tap the map to choose {pinTarget === 'origin' ? 'your starting point' : 'your destination'}.</p>
        <button type="button" className="btn gm-btn-subtle" onClick={() => setPinTarget(null)} autoFocus
          onKeyDown={event => { if (event.key === 'Escape') setPinTarget(null) }}>Cancel map selection</button>
      </section>}
      {pickLocationMode && <button type="button" className="ap-cancel-pick btn btn-light shadow"
        onClick={() => setPickLocationMode(false)}>Cancel location selection</button>}
      <div id="main-interactive-ui">
        {section && <section className="gm-section-picker shadow" aria-label="Report a passage">
          <div aria-live="polite"><strong>Report a passage · {confirmationProfile}</strong>
            <div>{section.length === 0 ? 'Choose the start of a straight section you passed.'
              : section.length === 1 ? 'Choose the end, 10–100 m from the start.'
              : `You marked ${Math.round(haversineMeters(section[0], section[1]))} m. Confirm you passed this section today.`}</div>
            <small>Both points, profile and time are shared for 7 days. No GPS trace.</small>
          </div>
          {sectionError && <div className="text-danger" role="alert">{sectionError}</div>}
          <div className="d-flex gap-2 mt-2">
            {section.length === 2 && <button className="btn btn-primary btn-sm" disabled={savingSection}
              onClick={saveSection}>I passed this section</button>}
            {!!section.length && <button className="btn btn-outline-secondary btn-sm" disabled={savingSection}
              onClick={() => { setSection([]); setSectionError('') }}>Reset</button>}
            <button className="btn btn-outline-secondary btn-sm" disabled={savingSection} onClick={() => setSection(null)}>Cancel</button>
          </div>
        </section>}
        {!section && !directionsOpen && !navigating && !pickLocationMode && <SearchOverlay
          campus={campus}
          needsGroup={needsGroup}
          obstacles={obstacles}
          filtered={activeCategoryFilter !== 'all' || !showObstacles}
          onOpenLayers={() => setDrawerState({ open: true, tab: 'layers' })}
          locating={locating}
          located={!!location}
          onLocate={() => {
            if (!location) return locate()
            clearLocation()
            setCampusFocus(value => value + 1)
            setToast(null)
          }}
          onOpenDrawer={() => setDrawerState({ open: true, tab: 'menu' })}
          onVoiceDestination={query => {
            handleOpenDirections()
            setDestinationId('')
            setVoiceDestination(query)
          }}
          onOpenDirections={handleOpenDirections}
          onSelectObstacle={handleSelectObstacle}
          onNeedsGroupChange={handleNeedsGroupChange}
          onOpenReport={() => handleOpenReport()}
        />}

        {/* Google Maps Directions Sidebar (Desktop) / Top+Bottom Sheet (Mobile) */}
        {directionsOpen && !navigating && !isPicking && (
          <DirectionsPanel
            initialDestination={voiceDestination}
            places={rerouteOrigin ? [...routePlaces, rerouteOrigin] : routePlaces}
            originId={rerouteOrigin?.id ?? originId}
            destinationId={destinationId}
            needsGroup={needsGroup}
            evaluation={evaluation}
            notice={toast}
            hintText={hintText}
            coverageAvailable={passages !== undefined}
            routeStatus={[avoidance.loading ? 'Looking for a detour…' : baseRoutes.status, notice].filter(Boolean).join(' ')}
            networkError={baseRoutes.networkError}
            isOnline={isOnline}
            sessionFallbackRoute={sessionFallbackRoute}
            checkingDetour={avoidance.loading}
            compareValhalla={compareValhalla}
            comparisonRoute={comparisonRoute}
            comparisonStatus={comparison.status}
            selectedRouteId={effectiveRouteId}
            collapsed={panelCollapsed}
            voiceSupported={voice.supported}
            onToggleCollapse={() => setPanelCollapsed((v) => !v)}
            onClose={() => {
              setDirectionsOpen(false)
              setPanelCollapsed(false)
              setRerouteOrigin(null)
            }}
            onOpenDrawer={() => setDrawerState({ open: true, tab: 'menu' })}
            onOriginChange={(id) => {
              setRerouteOrigin(null)
              setOriginId(id)
              setSelectedRouteId(null)
            }}
            onDestinationChange={(id) => {
              setDestinationId(id)
              setSelectedRouteId(null)
            }}
            onPickOnMap={target => {
              setSelectedPlace(null)
              setSelectedObstacleId(null)
              setToast(null)
              setPinTarget(target)
            }}
            onGooglePlace={(target, placeId, name, coords, accessibility) => {
              if (target === 'destination') setVoiceDestination('')
              setRerouteOrigin(null)
              const id = `google-${campus}-${placeId}`
              setGooglePlaces((places) => [...places.filter((place) => place.id !== id),
                { id, name, shortName: name, subtitle: '', campus, coords, category: 'landmark', accessibility }])
              if (target === 'origin') setOriginId(id)
              else setDestinationId(id)
              setSelectedRouteId(null)
            }}
            onSwap={() => {
              setRerouteOrigin(null)
              setOriginId(destinationId)
              setDestinationId(originId)
              setSelectedRouteId(null)
            }}
            onNeedsGroupChange={handleNeedsGroupChange}
            onSelectRoute={(id) => setSelectedRouteId(id)}
            onSelectObstacle={handleSelectObstacle}
            onStartNavigation={handleStartNavigation}
            onSpeakText={(text) => voice.speak(text, true)}
          />
        )}

        {/* Turn-by-Turn Voice Navigation Mode */}
        {navigating && activeRoute && (
          <NavigationPanel confirmationProfile={confirmationProfile}
            route={activeRoute}
            stepIndex={navStepIndex}
            campusNotice={localPaths.features?.length
              ? 'Potential mapped barriers near route: ' + mappedAlerts.length + '. Access unverified.'
              : 'Campus map data unavailable.'}
            voiceEnabled={voice.enabled}
            voiceSupported={voice.supported}
            isOnline={isOnline}
            navHint={navHint}
            gpsStatus={[toast, gpsStatus].filter(Boolean).join(' ')}
            isDeviated={isDeviated}
            activePromptObstacleId={navPromptObstacleId}
            onNextStep={handleNextStep}
            onPrevStep={handlePrevStep}
            onSpeakStep={() => {
              const step = activeRoute.steps[navStepIndex]
              if (step) voice.speak(step.instruction, true)
            }}
            onToggleVoice={voice.toggle}
            onRecalculateFromDeviation={handleRecalculateFromDeviation}
            onCannotPassHere={handleCannotPassHere}
            onRespondConfirmation={handleConfirmObstacleStatus}
            onExit={handleExitNavigation}
          />
        )}

        {/* Obstacle / Place Detail Card */}
        {!navigating && !isPicking && (selectedObstacle || selectedPlace) && (
          <ObstacleDetailCard confirmationProfile={confirmationProfile}
            obstacle={selectedObstacle}
            place={selectedPlace}
            needsGroup={needsGroup}
            voiceSupported={voice.supported}
            feedbackMessage={detailFeedback}
            onClose={() => {
              setSelectedObstacleId(null)
              setSelectedPlace(null)
            }}
            onConfirmStatus={handleConfirmObstacleStatus}
            onAdminAction={account?.role === 'admin' ? (id, type) => { void changeObstacle(id, type) } : undefined}
            onDirectionsToPlace={(place) => handleOpenDirections(place)}
            onReportNearPlace={(place) => handleOpenReport(place.coords, place.name)}
            onSpeakText={(text) => voice.speak(text, true)}
          />
        )}
      </div>

      {/* Report Obstacle Modal (v2 + AI Draft + 20m Duplicate Detection) */}
      <ReportModal
        key={`${campus}-${reportCoords[0]}-${reportCoords[1]}-${reportOpen}`}
        open={reportOpen}
        campus={campus}
        needsGroup={needsGroup}
        initialCoords={reportCoords}
        initialLocationName={reportLocationName}
        existingObstacles={obstacles}
        onStartPickOnMap={() => {
          setReportOpen(false)
          setPickLocationMode(true)
        }}
        onClose={() => {
          setReportOpen(false)
          setPickLocationMode(false)
        }}
        onSubmitNew={handleSubmitNewObstacle}
        onMergeDuplicate={handleMergeDuplicateObstacle}
      />

      {/* Google Maps Hamburger Slide-Out Drawer */}
      <SideDrawer
        key={`${drawerState.tab}-${drawerState.open}`}
        open={drawerState.open}
        initialTab={drawerState.tab}
        voiceSupported={voice.supported}
        preferCoverage={preferCoverage}
        onPreferCoverage={value => { setPreferCoverage(value); setSelectedRouteId(null) }}
        compareValhalla={compareValhalla}
        onCompareValhalla={setCompareValhalla}
        layers={{
          mapLayer, onMapLayerChange: handleMapLayerChange,
          showObstacles, setShowObstacles,
          showTraffy, setShowTraffy, osm, localPaths, activeCategoryFilter, setActiveCategoryFilter,
        }}
        campus={campus}
        theme={theme}
        needsGroup={needsGroup}
        voiceEnabled={voice.enabled}
        obstacles={obstacles}
        onClose={() => setDrawerState((prev) => ({ ...prev, open: false }))}
        obstacleSyncStatus={obstacleSyncStatus}
        account={account}
        onAccountChange={setAccount}
        onPassage={navigating ? undefined : () => {
          setDrawerState({ open: false, tab: 'menu' })
          setDirectionsOpen(false)
          setSelectedObstacleId(null)
          setSelectedPlace(null)
          clearLocation()
          setSectionError('')
          setSection([])
        }}
        onSwitchCampus={handleSwitchCampus}
        onToggleTheme={handleToggleTheme}
        onToggleVoice={voice.toggle}
        onSelectObstacle={handleSelectObstacle}
        onOpenReport={() => handleOpenReport()}
      />

      {/* Toast feedback */}
      {toast && !directionsOpen && !navigating && (
        <div className="gm-toast shadow-lg" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  )
}
