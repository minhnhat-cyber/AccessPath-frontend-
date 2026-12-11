import { useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react'
import {
  CAMPUSES,
  PLACES,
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
import { useVoiceGuidance } from './hooks/useVoiceGuidance'
import { useLiveRoutes } from './hooks/useLiveRoutes'
import { mergeRemote, useObstacleDatabase } from './hooks/useObstacleDatabase'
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
  const [needsGroup, setNeedsGroup] = useState<NeedsGroupId>('wheelchair')

  const [originId, setOriginId] = useState('')
  const [destinationId, setDestinationId] = useState('')
  const [googlePlaces, setGooglePlaces] = useState<Place[]>([])
  const routePlaces = useMemo(() => [...PLACES, ...googlePlaces], [googlePlaces])

  const [obstacles, setObstacles] = useState<Obstacle[]>(loadStoredObstacles)
  const [account, setAccount] = useState<Account | null>(null)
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

  const [directionsOpen, setDirectionsOpen] = useState<boolean>(false)
  const [compareValhalla, setCompareValhalla] = useState(false)
  const [panelCollapsed, setPanelCollapsed] = useState<boolean>(false)
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null)

  const [selectedObstacleId, setSelectedObstacleId] = useState<string | null>(null)
  const [selectedPlace, setSelectedPlace] = useState<Place | null>(null)
  const [detailFeedback, setDetailFeedback] = useState<string | null>(null)

  // Turn-by-turn navigation state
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
  const [drawerState, setDrawerState] = useState<{ open: boolean; tab: 'menu' | 'reports' }>({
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
    () => evaluateAndRankRoutes(baseRoutes.routes, obstacles, needsGroup, false),
    [baseRoutes.routes, obstacles, needsGroup],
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
    () => evaluateAndRankRoutes(candidates, obstacles, needsGroup, true),
    [candidates, obstacles, needsGroup]
  )
  const sessionFallbackEvaluation = useMemo(
    () =>
      baseRoutes.lastGoodRoutes.length > 0
        ? evaluateAndRankRoutes(baseRoutes.lastGoodRoutes, obstacles, needsGroup, false)
        : null,
    [baseRoutes.lastGoodRoutes, obstacles, needsGroup]
  )
  const sessionFallbackRoute = sessionFallbackEvaluation?.routes[0] ?? null

  // Keep selectedRouteId valid and default to highest-ranked route
  const effectiveRouteId = useMemo(() => {
    if (selectedRouteId && evaluation.routes.some((r) => r.id === selectedRouteId)) {
      return selectedRouteId
    }
    return evaluation.routes[0]?.id ?? null
  }, [evaluation.routes, selectedRouteId])

  const activeRoute = useMemo(
    () => evaluation.routes.find((r) => r.id === effectiveRouteId) ?? evaluation.routes[0] ?? null,
    [evaluation.routes, effectiveRouteId]
  )

  // Filtered obstacles for map display (when category chip is active)
  const visibleObstacles = useMemo(() => {
    return obstacles.filter((obs) => !obs.id.startsWith('test-algorithm-')
      && computeTrust(obs, needsGroup).status !== 'removed'
      && (activeCategoryFilter === 'all' || obs.type === activeCategoryFilter))
  }, [obstacles, activeCategoryFilter, needsGroup])

  const activeObstacleCount = useMemo(() => {
    return obstacles.filter(
      (obs) => obs.campus === campus && computeTrust(obs, needsGroup).status !== 'removed'
    ).length
  }, [obstacles, campus, needsGroup])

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
  const advanceAtGpsPoint = useEffectEvent((point: LatLng) => {
    const current = activeRoute?.steps[navStepIndex]
    const next = activeRoute?.steps[navStepIndex + 1]
    if (!current || !next || haversineMeters(point, next.coords) > 12
      || haversineMeters(current.coords, next.coords) < 12) return
    setNavStepIndex(navStepIndex + 1)
    voice.speak(next.instruction)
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

  function handleSwitchCampus(nextCampus: CampusId) {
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
    if (place.campus !== campus) setCampus(place.campus)
    setSelectedObstacleId(null)
    setSelectedPlace(place)
    setDetailFeedback(null)
  }

  function handleSelectObstacle(obstacleId: string) {
    setSelectedPlace(null)
    setSelectedObstacleId(obstacleId)
    setDetailFeedback(null)
  }

  function handleStartNavigation() {
    if (!activeRoute?.steps.length) return
    setNavigating(true)
    setGpsStatus(navigator.geolocation ? 'Waiting for GPS…' : 'Location unavailable. You can follow the steps manually.')
    setNavStepIndex(0)
    setDeviationReadings(0)
    setDismissedPromptIds([])
    setSelectedObstacleId(null)
    setSelectedPlace(null)

    const firstStep = activeRoute.steps[0]
    const warningNote =
      activeRoute.matchedObstacles.length > 0
        ? ` Watch for ${activeRoute.matchedObstacles.length} reported obstacle${activeRoute.matchedObstacles.length === 1 ? '' : 's'} along this route.`
        : ''
    if (firstStep) {
      voice.speak(`Starting navigation via ${activeRoute.name}. ${firstStep.instruction}${warningNote}`)
    }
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
    setDrawerState({ open: true, tab: 'menu' })
    showToast('Sign in to submit or confirm a report.')
    return null
  }

  async function changeObstacle(id: string, action: 'still_there' | 'cleared' | 'verify' | 'archive') {
    if (!requireAccount()) return false
    try {
      const response = await fetch('/api/obstacles', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action, group: needsGroup }),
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
      reporterGroup: needsGroup,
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
    const reEval = evaluateAndRankRoutes(candidates, nextObstacles, needsGroup, true)
    const bestNew = reEval.routes[0]

    if (bestNew && bestNew.id !== activeRoute.id) {
      setSelectedRouteId(bestNew.id)
      setNavStepIndex(0)
      setDeviationReadings(0)
      const msg = `Rerouted to ${bestNew.name} (${bestNew.durationMinutes} min) to avoid reported blockage.`
      showToast(msg)
      voice.speak(`Blockage reported. ${msg}`)
    } else {
      const msg =
        'Blockage recorded. Checking route options.'
      showToast(msg)
      voice.speak(msg)
    }
  }

  function handleOpenReport(coords?: LatLng, locationLabel?: string) {
    if (!requireAccount()) return
    const defaultPlace = PLACES.find((p) => p.id === destinationId) ?? PLACES[0]
    setReportCoords(coords ?? defaultPlace.coords)
    setReportLocationName(locationLabel ?? defaultPlace.name)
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
          reporterGroup: sub.reporterGroup,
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
            reporterGroup: sub.reporterGroup,
            timestamp: new Date().toISOString(),
            impacts: sub.impacts,
            description: sub.description,
            photo: sub.photo,
          },
          ...obs.reports,
        ]
        const distinctReporterCount = new Set(
          updatedReports.filter((r) => !r.inactive).map((r) => r.reporterId)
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

  const sidebarVisibleDesktop = directionsOpen && !panelCollapsed && !navigating

  return (
    <div
      className={`gm-app-root theme-${theme}`}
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
        onMapLayerChange={handleMapLayerChange}
        places={routePlaces}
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
        pickLocationMode={pickLocationMode}
        pickedCoords={pickLocationMode || reportOpen ? reportCoords : null}
        showObstacles={showObstacles}
        onToggleObstacles={() => setShowObstacles((v) => !v)}
        onSelectRoute={(id) => setSelectedRouteId(id)}
        onSelectObstacle={handleSelectObstacle}
        onSelectPlace={handleSelectPlace}
        onPickCoords={(coords) => {
          if (!requireAccount()) return
          setReportCoords(coords)
          setReportLocationName(`Selected point (${coords[0].toFixed(4)}, ${coords[1].toFixed(4)})`)
          setPickLocationMode(false)
          setReportOpen(true)
        }}
        onOpenReportAt={(coords, label) => handleOpenReport(coords, label)}
        onSwitchCampus={handleSwitchCampus}
      />

      {/* Top-level Offline Network Status Banner */}
      {!isOnline && (
        <div className="gm-network-banner shadow-sm" role="alert">
          Offline — live routing &amp; syncing paused. Loaded session directions and local reports remain available.
        </div>
      )}

      {/* Floating Search Bar, Chips, and Top-Right Utility Controls */}
      <div id="main-interactive-ui">
        <SearchOverlay
          campus={campus}
          theme={theme}
          needsGroup={needsGroup}
          places={PLACES}
          obstacles={obstacles}
          activeCategoryFilter={activeCategoryFilter}
          directionsOpen={directionsOpen}
          navigating={navigating}
          voiceEnabled={voice.enabled}
          voiceSupported={voice.supported}
          activeObstacleCount={activeObstacleCount}
          onOpenDrawer={() => setDrawerState({ open: true, tab: 'menu' })}
          onOpenDirections={handleOpenDirections}
          onSelectPlace={handleSelectPlace}
          onSelectObstacle={handleSelectObstacle}
          onNeedsGroupChange={handleNeedsGroupChange}
          onCategoryFilterChange={setActiveCategoryFilter}
          onOpenReport={() => handleOpenReport()}
          onToggleVoice={voice.toggle}
          onToggleTheme={handleToggleTheme}
          onOpenReportsList={() => setDrawerState({ open: true, tab: 'reports' })}
        />

        {/* Google Maps Directions Sidebar (Desktop) / Top+Bottom Sheet (Mobile) */}
        {directionsOpen && !navigating && (
          <DirectionsPanel
            campus={campus}
            places={rerouteOrigin ? [...routePlaces, rerouteOrigin] : routePlaces}
            originId={rerouteOrigin?.id ?? originId}
            destinationId={destinationId}
            needsGroup={needsGroup}
            evaluation={evaluation}
            routeStatus={avoidance.loading ? 'Looking for a detour…' : baseRoutes.status}
            networkError={baseRoutes.networkError}
            isOnline={isOnline}
            sessionFallbackRoute={sessionFallbackRoute}
            checkingDetour={avoidance.loading}
            compareValhalla={compareValhalla}
            comparisonRoute={comparisonRoute}
            comparisonStatus={comparison.status}
            onToggleValhalla={() => setCompareValhalla((value) => !value)}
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
            onGooglePlace={(target, placeId, name, coords, accessibility) => {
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
          <NavigationPanel
            route={activeRoute}
            stepIndex={navStepIndex}
            voiceEnabled={voice.enabled}
            voiceSupported={voice.supported}
            isOnline={isOnline}
            gpsStatus={gpsStatus}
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
        {!navigating && (selectedObstacle || selectedPlace) && (
          <ObstacleDetailCard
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
        campus={campus}
        theme={theme}
        needsGroup={needsGroup}
        voiceEnabled={voice.enabled}
        obstacles={obstacles}
        onClose={() => setDrawerState((prev) => ({ ...prev, open: false }))}
        obstacleSyncStatus={obstacleSyncStatus}
        account={account}
        onAccountChange={setAccount}
        onSwitchCampus={handleSwitchCampus}
        onToggleTheme={handleToggleTheme}
        onToggleVoice={voice.toggle}
        onSelectObstacle={handleSelectObstacle}
        onOpenReport={() => handleOpenReport()}
      />

      {/* Toast feedback */}
      {toast && (
        <div className="gm-toast shadow-lg" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  )
}
