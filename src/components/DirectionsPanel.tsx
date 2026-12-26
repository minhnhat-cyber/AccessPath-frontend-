import { useState } from 'react'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import MenuRoundedIcon from '@mui/icons-material/MenuRounded'
import SwapVertRoundedIcon from '@mui/icons-material/SwapVertRounded'
import TripOriginRoundedIcon from '@mui/icons-material/TripOriginRounded'
import LocationOnRoundedIcon from '@mui/icons-material/LocationOnRounded'
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded'
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded'
import NavigationRoundedIcon from '@mui/icons-material/NavigationRounded'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import BlockRoundedIcon from '@mui/icons-material/BlockRounded'
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded'
import AltRouteRoundedIcon from '@mui/icons-material/AltRouteRounded'
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import VolumeUpRoundedIcon from '@mui/icons-material/VolumeUpRounded'
import { NEEDS_PROFILES } from '../data/campuses'
import {
  formatDistance,
  IMPACT_LABELS,
  MAX_HARD_DETOUR_RATIO,
  PATH_CONTEXT_LABELS,
  TRUST_LABELS,
} from '../engine/routeEvaluator'
import type {
  CandidateRoute,
  EvaluatedRoute,
  LatLng,
  NeedsGroupId,
  Place,
  PlaceAccessibility,
  RouteEvaluationResult,
} from '../types/accesspath'
import { ProfileSelect } from './SearchOverlay'
import { PlacesSearch } from './PlacesSearch'
import { PlaceAccessibilityCard } from './PlaceAccessibilityCard'

interface DirectionsPanelProps {
  places: Place[]
  initialDestination?: string
  originId: string
  destinationId: string
  needsGroup: NeedsGroupId
  evaluation: RouteEvaluationResult
  notice: string | null
  routeStatus: string
  networkError: 'offline' | 'timeout' | 'error' | null
  isOnline: boolean
  sessionFallbackRoute?: EvaluatedRoute | null
  checkingDetour: boolean
  compareValhalla: boolean
  comparisonRoute?: CandidateRoute
  comparisonStatus: string
  selectedRouteId: string | null
  collapsed: boolean
  voiceSupported: boolean
  onToggleCollapse: () => void
  onClose: () => void
  onOpenDrawer: () => void
  onOriginChange: (id: string) => void
  onDestinationChange: (id: string) => void
  onPickOnMap: (target: 'origin' | 'destination') => void
  onGooglePlace: (target: 'origin' | 'destination', id: string, name: string, coords: LatLng, accessibility?: PlaceAccessibility) => void
  onSwap: () => void
  onNeedsGroupChange: (group: NeedsGroupId) => void
  onSelectRoute: (routeId: string) => void
  onSelectObstacle: (obstacleId: string) => void
  hintText: string
  coverageAvailable: boolean
  onStartNavigation: () => void
  onSpeakText: (text: string) => void
}

export function DirectionsPanel({
  places,
  initialDestination,
  originId,
  destinationId,
  needsGroup,
  evaluation,
  notice,
  routeStatus,
  networkError,
  isOnline,
  sessionFallbackRoute,
  checkingDetour,
  compareValhalla,
  comparisonRoute,
  comparisonStatus,
  selectedRouteId,
  collapsed,
  voiceSupported,
  onToggleCollapse,
  onClose,
  onOpenDrawer,
  onOriginChange,
  onDestinationChange,
  onPickOnMap,
  onGooglePlace,
  onSwap,
  onNeedsGroupChange,
  onSelectRoute,
  onSelectObstacle,
  hintText,
  coverageAvailable,
  onStartNavigation,
  onSpeakText,
}: DirectionsPanelProps) {
  const [detailsId, setDetailsId] = useState<string | null>(null)
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(false)
  const originName = places.find((place) => place.id === originId)?.name
  const destination = places.find((place) => place.id === destinationId)
  const destinationName = destination?.name
  const selectedRoute: EvaluatedRoute | undefined =
    evaluation.routes.find((r) => r.id === selectedRouteId) ?? evaluation.routes[0]

  const firstBarrier = selectedRoute?.matchedObstacles.find(match => match.challenge !== 'passable')
  const activeProfile = NEEDS_PROFILES.find((p) => p.id === needsGroup) ?? NEEDS_PROFILES[0]

  function handleSpeakRouteSummary(route: EvaluatedRoute) {
    const warnings =
      route.matchedObstacles.length > 0
        ? `Warnings along route: ${route.matchedObstacles
            .map(
              (m) =>
                `${m.obstacle.title}${m.obstacle.pathContext ? ` (${PATH_CONTEXT_LABELS[m.obstacle.pathContext]})` : ''}${m.ambiguousPath ? ', affected path uncertain' : ''}, rated ${IMPACT_LABELS[m.challenge]}, status ${TRUST_LABELS[m.trustStatus]}`
            )
            .join('. ')}.`
        : 'No active obstacle reports were found within 15 meters of this route. Accessibility is unverified; absence of reports does not confirm that the route is passable.'
    onSpeakText(
      `Selected route: ${route.name}. ${route.durationMinutes} minutes, ${formatDistance(route.distanceMeters)}. ${coverageAvailable ? route.coveragePercent + '% age-weighted passage coverage.' : 'Passage coverage unknown.'} ${warnings} ${hintText}`
    )
  }

  return (
    <>
      <aside
        className={`gm-directions-sidebar shadow-lg ${collapsed ? 'collapsed' : ''}`}
        aria-label="Route planner and accessibility ranking"
      >
        {/* Top Google Maps Directions Header */}
        <div className="gm-dir-header">
          <div className="d-flex align-items-center justify-content-between gap-2 mb-2">
            <button
              type="button"
              className="gm-icon-btn"
              aria-label="Open menu"
              onClick={onOpenDrawer}
            >
              <MenuRoundedIcon fontSize="small" />
            </button>

            <ProfileSelect value={needsGroup} onChange={onNeedsGroupChange} />

            <button
              type="button"
              className="gm-icon-btn"
              aria-label="Close directions"
              title="Close directions"
              onClick={onClose}
            >
              <CloseRoundedIcon fontSize="small" />
            </button>
          </div>

          {/* Stacked Origin & Destination Inputs (Exact Google Maps Geometry) */}
          <div className="gm-endpoints-row">
            <div className="gm-endpoint-track" aria-hidden="true">
              <TripOriginRoundedIcon sx={{ fontSize: 15 }} className="text-primary" />
              <span className="gm-dotted-line" />
              <LocationOnRoundedIcon sx={{ fontSize: 18 }} className="text-danger" />
            </div>

            <div className="gm-endpoint-inputs flex-grow-1">
              <div className="ap-endpoint-field">
                <PlacesSearch label="Enter starting address" selectedName={originName}
                  onClear={() => onOriginChange('')}
                  onSelect={(id, name, coords, accessibility) => onGooglePlace('origin', id, name, coords, accessibility)} />
                <button type="button" className="gm-icon-btn ap-pin-button" aria-label="Pick starting point on map"
                  title="Pick starting point on map" onClick={() => onPickOnMap('origin')}>
                  <LocationOnRoundedIcon />
                </button>
              </div>
              <div className="ap-endpoint-field">
                <PlacesSearch initialQuery={initialDestination} label="Enter destination address" selectedName={destinationName}
                  onClear={() => onDestinationChange('')}
                  onSelect={(id, name, coords, accessibility) => onGooglePlace('destination', id, name, coords, accessibility)} />
                <button type="button" className="gm-icon-btn ap-pin-button" aria-label="Pick destination on map"
                  title="Pick destination on map" onClick={() => onPickOnMap('destination')}>
                  <LocationOnRoundedIcon />
                </button>
              </div>
            </div>

            <button
              type="button"
              className="gm-icon-btn gm-swap-btn"
              aria-label="Reverse starting point and destination"
              title="Swap origin and destination"
              onClick={onSwap}
            >
              <SwapVertRoundedIcon fontSize="small" />
            </button>
          </div>

        </div>

        {/* Scrollable Body (on mobile becomes collapsible bottom sheet) */}
        <div className={`gm-dir-body ${mobileSheetExpanded ? 'expanded' : ''}`}>
          <button
            type="button"
            className="gm-sheet-handle d-lg-none"
            aria-label={mobileSheetExpanded ? 'Collapse route details' : 'Expand route details'}
            onClick={() => setMobileSheetExpanded((v) => !v)}
          >
            <span className="gm-sheet-pill" />
            <span className="small gm-muted d-flex align-items-center gap-1">
              {evaluation.routes.length > 1 ? `Compare ${evaluation.routes.length} routes` : 'Route overview'}
              {mobileSheetExpanded ? <ExpandMoreRoundedIcon fontSize="small" /> : <ExpandLessRoundedIcon fontSize="small" />}
            </span>
          </button>

          {notice && <p role="status" className="small fw-semibold mx-3 mt-2 mb-0">{notice}</p>}
          {destination?.accessibility?.wheelchairAccessibleEntrance === false &&
            <p role="alert" className="alert alert-warning m-2 small">Google Maps lists no wheelchair-accessible entrance at this destination.</p>}

          {/* Network / Offline / API Timeout Status Banner */}
          {(!isOnline || networkError) && (
            <div className="alert alert-warning gm-v2-alert mx-3 mt-3 mb-2 py-2 px-3 small" role="alert">
              <div className="fw-semibold">
                {!isOnline || networkError === 'offline'
                  ? 'Offline — routing service unavailable'
                  : networkError === 'timeout'
                    ? 'Routing API timed out'
                    : 'Network or routing service error'}
              </div>
              <div className="mt-1">
                Cannot refresh routes right now.
                {sessionFallbackRoute || selectedRoute
                  ? ' Text directions loaded earlier in this session remain available below, along with local obstacle reports.'
                  : ' Local obstacle reports remain visible; reconnect to request new routes.'}
              </div>
            </div>
          )}

          {/* v2 Step 5 Alerts: Hard Detour Cap, ORS Avoidance, or No Suitable Route */}
          {evaluation.noSuitableRoute && evaluation.routes.length > 0 && !checkingDetour && (
            <div className="alert alert-danger gm-v2-alert mx-3 mt-2 mb-0 py-2 px-3 small" role="alert">
              {evaluation.routes[0]?.exceedsHardDetourCap &&
              evaluation.routes[0].impassableConfirmed + evaluation.routes[0].impassableUnverified === 0 ? (
                <>
                  <div className="fw-semibold d-flex align-items-center gap-1">
                    <WarningAmberRoundedIcon sx={{ fontSize: 16 }} /> Detour too long
                  </div>
                  <div className="mt-1">
                    No route recommended. The detour exceeds {MAX_HARD_DETOUR_RATIO}× the shortest distance.
                  </div>
                </>
              ) : (
                <>
                  <div className="fw-semibold d-flex align-items-center gap-1">
                    <BlockRoundedIcon sx={{ fontSize: 16 }} /> No route without reported blockers
                  </div>
                  <div className="mt-1">
                    All options have a confirmed or possible blockage for this profile. Review before starting.
                  </div>
                </>
              )}
            </div>
          )}

          {evaluation.usedAvoidanceFallback && !evaluation.noSuitableRoute && (
            <div className="alert alert-primary gm-v2-alert mx-3 mt-3 mb-2 py-2 px-3 small" role="status">
              <div className="fw-semibold d-flex align-items-center gap-1">
                <AltRouteRoundedIcon sx={{ fontSize: 16 }} /> Alternative candidate found
              </div>
            </div>
          )}

          {/* Route Cards List */}
          {routeStatus && <p className="px-3 pt-2 small gm-muted" role="status">{routeStatus}</p>}
          {originId && destinationId && originId !== destinationId && compareValhalla && (
            <div className="small px-3 py-2 border-bottom" role="status">
              {comparisonRoute ? <>
                <span className="gm-valhalla-key" aria-hidden="true" /> Valhalla (Experimental) · {formatDistance(comparisonRoute.distanceMeters)} · {comparisonRoute.durationMinutes} min
                {' · '}<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>
              </> : comparisonStatus}
            </div>
          )}
          {evaluation.routes.length === 0 ? (
            <div className="p-3 small">
              {!routeStatus && <p className="text-center gm-muted mb-0">{originId && originId === destinationId
                ? 'Choose two different points.'
                : 'Enter an address or use the pin buttons to choose points on the map.'}</p>}
              {(!isOnline || networkError) && sessionFallbackRoute && sessionFallbackRoute.steps.length > 0 && (
                <div className="mt-2 p-3 border rounded bg-body-tertiary">
                  <div className="fw-semibold mb-1">
                    Last loaded session directions: {sessionFallbackRoute.name} ({sessionFallbackRoute.durationMinutes} min · {formatDistance(sessionFallbackRoute.distanceMeters)})
                  </div>
                  <ol className="gm-steps-list mt-2 mb-0">
                    {sessionFallbackRoute.steps.map((step, idx) => (
                      <li key={idx} className="gm-step-row">
                        <span className="gm-step-num">{idx + 1}</span>
                        <div>
                          <div className="small fw-medium">{step.instruction}</div>
                          <div className="gm-step-dist">{step.distanceText}</div>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          ) : (
            <div className="gm-route-list" role="group" aria-label="Evaluated walking routes">
              {evaluation.routes.map((route) => {
                const isSelected = route.id === selectedRoute?.id
                const expanded = isSelected && detailsId === route.id
                const count = route.matchedObstacles.length
                const shorterBy = evaluation.routes[0].distanceMeters - route.distanceMeters

                return (
                  <article key={route.id} className={`gm-route-item ${isSelected ? 'selected' : ''}`}>
                    <button type="button" className="ap-route-choice" aria-pressed={isSelected}
                      onClick={() => { onSelectRoute(route.id); setDetailsId(null) }}>
                      <span className="d-flex align-items-center gap-2 flex-wrap">
                        <strong className="gm-route-mins">{route.durationMinutes} min</strong>
                        <span>{formatDistance(route.distanceMeters)}</span>
                        {route.isRecommended && <span className="gm-badge-rec">
                          <CheckCircleOutlineRoundedIcon sx={{ fontSize: 15 }} /> Best match
                        </span>}
                        {route.isFallbackOnly && <span className="gm-badge-danger">Fallback only</span>}
                      </span>
                      <span className="d-block small mt-1">
                        {route.name} · {count} reported obstacle{count === 1 ? '' : 's'} · {route.providerLabel}
                      </span>
                      {route.impassableConfirmed > 0 && <span className="ap-route-alert">
                        <BlockRoundedIcon fontSize="small" /> {route.impassableConfirmed} confirmed blockage{route.impassableConfirmed === 1 ? '' : 's'}
                      </span>}
                      {route.impassableUnverified > 0 && <span className="ap-route-alert">
                        <WarningAmberRoundedIcon fontSize="small" /> {route.impassableUnverified} possible blockage{route.impassableUnverified === 1 ? '' : 's'} (unverified)
                      </span>}
                      {route.difficultCount > 0 && <span className="d-block mt-1 small fw-semibold">
                        {route.difficultCount} difficult section{route.difficultCount === 1 ? '' : 's'}
                      </span>}
                      {route.exceedsHardDetourCap ? <span className="ap-route-alert">
                        Detour too long · {route.lengthRatio.toFixed(2)}× shortest (limit {MAX_HARD_DETOUR_RATIO}×)
                      </span> : !route.withinLengthLimit && <span className="d-block small mt-1">
                        Longer detour · {route.lengthRatio.toFixed(2)}× shortest
                      </span>}
                      {!count && <span className="d-block small mt-1 fw-semibold">
                        Access unverified. Barriers may be unreported.
                      </span>}
                      {route.impassableUnverified > 0 && !route.impassableConfirmed && shorterBy > 0 &&
                        <span className="d-block small mt-1">{formatDistance(shorterBy)} shorter than the first option, with an unverified blockage.</span>}
                    </button>
                    {isSelected && <>
                      {hintText && <p className="small mt-2 mb-0 text-break" role="status">{hintText}</p>}
                      {!expanded && firstBarrier && (
                        <p className="small mt-2 mb-0 text-break">
                          <strong>First reported barrier:</strong> {firstBarrier.obstacle.title}
                          {' · ~'}{formatDistance(firstBarrier.orderAlongRoute)} from start
                          {' · '}{IMPACT_LABELS[firstBarrier.challenge]} · {TRUST_LABELS[firstBarrier.trustStatus]}
                          {firstBarrier.ambiguousPath && ' · Affected path uncertain'}
                        </p>
                      )}
                      {route.warnings?.map(warning => <p className="small mt-2 mb-0" key={warning}>{warning}</p>)}
                      <div className="d-flex gap-2 mt-2 ap-plan-actions">
                        <button type="button" className="btn btn-primary rounded-pill fw-semibold flex-grow-1"
                          disabled={!route.steps.length} onClick={onStartNavigation}>
                          <NavigationRoundedIcon fontSize="small" /> Start
                        </button>
                        <button type="button" className="btn gm-btn-subtle rounded-pill flex-grow-1"
                          aria-expanded={expanded} onClick={() => {
                            setDetailsId(expanded ? null : route.id)
                            if (!expanded) setMobileSheetExpanded(true)
                          }}>{expanded ? 'Hide details' : 'View details'}</button>
                      </div>
                      {expanded && <div className="gm-selected-details mt-3 pt-2">
                        <p className="small mb-2">{route.explanation}</p>
                        <p className="small mb-2">Recently reported sections · {coverageAvailable ? route.coveragePercent + '%' : 'Unknown'} for {activeProfile.label}.
                          {' '}Reports from the last 7 days count less as they age. They do not guarantee access.</p>
                        {voiceSupported && <button type="button" className="btn btn-sm gm-btn-subtle"
                          onClick={() => handleSpeakRouteSummary(route)}>
                          <VolumeUpRoundedIcon fontSize="small" /> Read summary (experimental)
                        </button>}

                        {route.matchedObstacles.length > 0 && (
                          <div className="mt-2">
                            <h3 className="gm-mini-heading mb-1">Reported obstacles in walking order</h3>
                            <p className="small gm-muted mb-2">Estimated distances from your starting point along the route.</p>
                            <ol className="list-unstyled d-flex flex-column gap-1 mt-1 mb-0">
                              {route.matchedObstacles.map((match) => (
                                <li key={match.obstacle.id}>
                                  <button
                                    type="button"
                                    className={`gm-warning-row level-${match.challenge}`}
                                    onClick={() => onSelectObstacle(match.obstacle.id)}
                                  >
                                    <span className="gm-warning-dot" />
                                    <span className="flex-grow-1 text-start text-break">
                                      <strong>{match.obstacle.title}</strong>
                                      <span className="d-block small">~{formatDistance(match.orderAlongRoute)} from start</span>
                                      <span className="d-block small gm-muted">
                                        {match.obstacle.pathContext && `${PATH_CONTEXT_LABELS[match.obstacle.pathContext]} · `}
                                        {match.ambiguousPath && 'Affected path uncertain · '}
                                        {IMPACT_LABELS[match.challenge]} · {TRUST_LABELS[match.trustStatus]} ·{' '}
                                        {match.distinctReporters} report{match.distinctReporters === 1 ? '' : 's'}
                                      </span>
                                    </span>
                                    <ChevronRightRoundedIcon fontSize="small" className="gm-muted" />
                                  </button>
                                </li>
                              ))}
                            </ol>
                          </div>
                        )}

                        <h3 className="fs-6 mt-3">Walking directions</h3>
                          <ol className="gm-steps-list mt-3 mb-0">
                            {route.steps.map((step, idx) => (
                              <li key={idx} className="gm-step-row">
                                <span className="gm-step-num">{idx + 1}</span>
                                <div>
                                  <div className="small fw-medium">{step.instruction}</div>
                                  <div className="gm-step-dist">{step.distanceText}</div>
                                </div>
                              </li>
                            ))}
                          </ol>
                      </div>}
                    </>}
                  </article>
                )
              })}
            </div>
          )}
          {destination && <PlaceAccessibilityCard place={destination} />}
        </div>

        {/* Desktop Google Maps Collapse Tab on Sidebar Edge */}
        <button
          type="button"
          className="gm-collapse-tab d-none d-lg-flex shadow-sm"
          aria-label={collapsed ? 'Expand directions panel' : 'Collapse directions panel'}
          onClick={onToggleCollapse}
        >
          {collapsed ? <ChevronRightRoundedIcon fontSize="small" /> : <ChevronLeftRoundedIcon fontSize="small" />}
        </button>
      </aside>
    </>
  )
}
