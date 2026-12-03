import { useState } from 'react'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import MenuRoundedIcon from '@mui/icons-material/MenuRounded'
import SwapVertRoundedIcon from '@mui/icons-material/SwapVertRounded'
import TripOriginRoundedIcon from '@mui/icons-material/TripOriginRounded'
import LocationOnRoundedIcon from '@mui/icons-material/LocationOnRounded'
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded'
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded'
import NavigationRoundedIcon from '@mui/icons-material/NavigationRounded'
import FormatListBulletedRoundedIcon from '@mui/icons-material/FormatListBulletedRounded'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import BlockRoundedIcon from '@mui/icons-material/BlockRounded'
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded'
import AltRouteRoundedIcon from '@mui/icons-material/AltRouteRounded'
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import VolumeUpRoundedIcon from '@mui/icons-material/VolumeUpRounded'
import { NEEDS_PROFILES } from '../data/campuses'
import { formatDistance, IMPACT_LABELS, TRUST_LABELS } from '../engine/routeEvaluator'
import type {
  CampusId,
  EvaluatedRoute,
  LatLng,
  NeedsGroupId,
  Place,
  RouteEvaluationResult,
} from '../types/accesspath'
import { ProfileIcon } from './SearchOverlay'
import { PlacesSearch } from './PlacesSearch'

interface DirectionsPanelProps {
  campus: CampusId
  places: Place[]
  originId: string
  destinationId: string
  needsGroup: NeedsGroupId
  evaluation: RouteEvaluationResult
  routeStatus: string
  checkingDetour: boolean
  selectedRouteId: string | null
  collapsed: boolean
  voiceSupported: boolean
  onToggleCollapse: () => void
  onClose: () => void
  onOpenDrawer: () => void
  onOriginChange: (id: string) => void
  onDestinationChange: (id: string) => void
  onGooglePlace: (target: 'origin' | 'destination', id: string, name: string, coords: LatLng) => void
  onSwap: () => void
  onNeedsGroupChange: (group: NeedsGroupId) => void
  onSelectRoute: (routeId: string) => void
  onSelectObstacle: (obstacleId: string) => void
  onStartNavigation: () => void
  onSpeakText: (text: string) => void
}

export function DirectionsPanel({
  campus,
  places,
  originId,
  destinationId,
  needsGroup,
  evaluation,
  routeStatus,
  checkingDetour,
  selectedRouteId,
  collapsed,
  voiceSupported,
  onToggleCollapse,
  onClose,
  onOpenDrawer,
  onOriginChange,
  onDestinationChange,
  onGooglePlace,
  onSwap,
  onNeedsGroupChange,
  onSelectRoute,
  onSelectObstacle,
  onStartNavigation,
  onSpeakText,
}: DirectionsPanelProps) {
  const [showSteps, setShowSteps] = useState(false)
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(false)
  const campusPlaces = places.filter((p) => p.campus === campus && !p.id.startsWith('google-'))
  const originName = places.find((place) => place.id === originId)?.name
  const destinationName = places.find((place) => place.id === destinationId)?.name
  const selectedRoute: EvaluatedRoute | undefined =
    evaluation.routes.find((r) => r.id === selectedRouteId) ?? evaluation.routes[0]

  const activeProfile = NEEDS_PROFILES.find((p) => p.id === needsGroup) ?? NEEDS_PROFILES[0]

  function handleSpeakRouteSummary(route: EvaluatedRoute) {
    const warnings =
      route.matchedObstacles.length > 0
        ? `Warnings along route: ${route.matchedObstacles
            .map(
              (m) =>
                `${m.obstacle.title}, rated ${IMPACT_LABELS[m.challenge]}, status ${TRUST_LABELS[m.trustStatus]}`
            )
            .join('. ')}.`
        : 'No active obstacle reports were found within 15 meters of this route. Accessibility is unverified; absence of reports does not confirm that the route is passable.'
    onSpeakText(
      `Selected route: ${route.name}. ${route.durationMinutes} minutes, ${formatDistance(route.distanceMeters)}. ${warnings}`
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

            {/* Google Maps Mode Selector Tabs -> AccessPath 3 Needs Groups */}
            <div className="gm-mode-tabs" role="tablist" aria-label="Select mobility or visual needs profile">
              {NEEDS_PROFILES.map((profile) => {
                const active = profile.id === needsGroup
                return (
                  <button
                    key={profile.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`gm-mode-tab ${active ? 'active' : ''}`}
                    title={profile.description}
                    onClick={() => onNeedsGroupChange(profile.id)}
                  >
                    <ProfileIcon group={profile.id} size={19} />
                    <span>{profile.shortLabel}</span>
                  </button>
                )
              })}
            </div>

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
              <PlacesSearch label="Enter starting address" selectedName={originName}
                onClear={() => onOriginChange('')}
                onSelect={(id, name, coords) => onGooglePlace('origin', id, name, coords)} />
              <PlacesSearch label="Enter destination address" selectedName={destinationName}
                onClear={() => onDestinationChange('')}
                onSelect={(id, name, coords) => onGooglePlace('destination', id, name, coords)} />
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

          <details className="mt-2 small">
            <summary>Campus landmarks</summary>
            <div className="mt-2 d-grid gap-2">
              <select aria-label="Campus starting point" className="form-select form-select-sm"
                value={campusPlaces.some(({ id }) => id === originId) ? originId : ''}
                onChange={(event) => onOriginChange(event.target.value)}>
                <option value="">Choose a starting landmark</option>
                {campusPlaces.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}
              </select>
              <select aria-label="Campus destination" className="form-select form-select-sm"
                value={campusPlaces.some(({ id }) => id === destinationId) ? destinationId : ''}
                onChange={(event) => onDestinationChange(event.target.value)}>
                <option value="">Choose a destination landmark</option>
                {campusPlaces.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}
              </select>
            </div>
          </details>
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
              {selectedRoute
                ? `${selectedRoute.durationMinutes} min (${formatDistance(selectedRoute.distanceMeters)}) · ${selectedRoute.name}`
                : 'Route options'}
              {mobileSheetExpanded ? <ExpandMoreRoundedIcon fontSize="small" /> : <ExpandLessRoundedIcon fontSize="small" />}
            </span>
          </button>

          {/* v2 Step 5 Alerts: ORS Avoidance or No Suitable Route */}
          {evaluation.noSuitableRoute && evaluation.routes.length > 0 && !checkingDetour && (
            <div className="alert alert-danger gm-v2-alert mx-3 mt-3 mb-2 py-2 px-3 small" role="alert">
              <div className="fw-semibold d-flex align-items-center gap-1">
                <BlockRoundedIcon sx={{ fontSize: 16 }} /> No route without reported blockers
              </div>
              <div className="mt-1">
                Every returned candidate has at least one reported impassable obstacle for {activeProfile.label.toLowerCase()}. Showing the candidate with the fewest reported blockers. Review every warning; conditions have not been verified on site.
              </div>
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
          {evaluation.routes.length === 0 ? (
            <div className="p-4 text-center gm-muted small">
              {!routeStatus && <p className="mb-0">Choose a starting address and a destination to find routes.</p>}
            </div>
          ) : (
            <div className="gm-route-list" role="radiogroup" aria-label="Evaluated walking routes">
              {evaluation.routes.map((route) => {
                const isSelected = route.id === selectedRoute?.id
                const totalBlocked = route.impassableConfirmed + route.impassableUnverified

                return (
                  <div
                    key={route.id}
                    role="radio"
                    aria-checked={isSelected}
                    tabIndex={0}
                    className={`gm-route-item ${isSelected ? 'selected' : ''}`}
                    onClick={() => onSelectRoute(route.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onSelectRoute(route.id)
                      }
                    }}
                  >
                    <div className="d-flex justify-content-between align-items-start gap-2">
                      <div>
                        <div className="d-flex align-items-center gap-2 flex-wrap">
                          <span className="gm-route-title">{route.name}</span>
                          {route.isRecommended && (
                            <span className="gm-badge-rec">
                              <CheckCircleOutlineRoundedIcon sx={{ fontSize: 13 }} /> Best match to current reports
                            </span>
                          )}
                          {route.isFallbackOnly && (
                            <span className="gm-badge-danger">Least blocked</span>
                          )}
                        </div>
                        <div className="small gm-muted mt-1">{route.providerLabel}</div>
                      </div>
                      <div className="text-end flex-shrink-0">
                        <div className={`gm-route-mins ${totalBlocked > 0 ? 'text-danger' : 'text-primary'}`}>
                          {route.durationMinutes} min
                        </div>
                        <div className="small gm-muted">{formatDistance(route.distanceMeters)}</div>
                      </div>
                    </div>

                    {/* Challenge -> Trust Transparent Breakdown Chips */}
                    <div className="d-flex flex-wrap gap-1 mt-2">
                      {route.impassableConfirmed > 0 && (
                        <span className="gm-metric-chip danger">
                          <BlockRoundedIcon sx={{ fontSize: 13 }} />
                          {route.impassableConfirmed} Impassable (Confirmed)
                        </span>
                      )}
                      {route.impassableUnverified > 0 && (
                        <span className="gm-metric-chip danger-soft">
                          <WarningAmberRoundedIcon sx={{ fontSize: 13 }} />
                          {route.impassableUnverified} Impassable (Unverified)
                        </span>
                      )}
                      {totalBlocked === 0 && (
                        <span className="gm-metric-chip clear">0 Impassable</span>
                      )}
                      {route.matchedObstacles.length === 0 && (
                        <span className="gm-metric-chip neutral">Accessibility unverified: no reports</span>
                      )}
                      <span className={`gm-metric-chip ${route.difficultCount > 0 ? 'warn' : 'neutral'}`}>
                        {route.difficultCount} Difficult
                      </span>
                      {!route.withinLengthLimit && (
                        <span className="gm-metric-chip neutral">
                          {route.lengthRatio.toFixed(1)}× length
                        </span>
                      )}
                    </div>

                    {/* Expanded details for the active selected route */}
                    {isSelected && (
                      <div className="gm-selected-details mt-3 pt-2">
                        {route.warnings?.map((warning) => <p className="small mb-2" key={warning}>{warning}</p>)}
                        {route.matchedObstacles.length === 0 && (
                          <div className="alert alert-secondary py-2 px-3 small mt-2 mb-2" role="status">
                            No active obstacle reports were found within 15 m of this route. Accessibility is unverified; no reports does not mean the route is passable.
                          </div>
                        )}
                        {voiceSupported && (
                          <button
                            type="button"
                            className="gm-icon-btn-xs"
                            title="Read route summary aloud"
                            aria-label="Read route summary aloud"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleSpeakRouteSummary(route)
                            }}
                          >
                            <VolumeUpRoundedIcon sx={{ fontSize: 16 }} />
                          </button>
                        )}

                        {/* Ordered Warnings Along Route */}
                        {route.matchedObstacles.length > 0 && (
                          <div className="mt-2">
                            <div className="gm-mini-heading">
                              Obstacles along route ({route.matchedObstacles.length} within 15 m buffer)
                            </div>
                            <div className="d-flex flex-column gap-1 mt-1">
                              {route.matchedObstacles.map((match) => (
                                <button
                                  key={match.obstacle.id}
                                  type="button"
                                  className={`gm-warning-row level-${match.challenge}`}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    onSelectObstacle(match.obstacle.id)
                                  }}
                                >
                                  <span className="gm-warning-dot" />
                                  <span className="flex-grow-1 text-start text-truncate">
                                    <strong>{match.obstacle.title}</strong>
                                    <span className="d-block small gm-muted">
                                      {IMPACT_LABELS[match.challenge]} · {TRUST_LABELS[match.trustStatus]} ·{' '}
                                      {match.distinctReporters} report{match.distinctReporters === 1 ? '' : 's'}
                                    </span>
                                  </span>
                                  <ChevronRightRoundedIcon fontSize="small" className="gm-muted" />
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Primary Action Buttons (Matches Google Maps & UI.jpg: Preview / Steps) */}
                        <div className="d-flex gap-2 mt-3">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm rounded-pill px-3 fw-semibold d-flex align-items-center gap-1 flex-grow-1 justify-content-center"
                            disabled={!route.steps.length}
                            onClick={(e) => {
                              e.stopPropagation()
                              onStartNavigation()
                            }}
                          >
                            <NavigationRoundedIcon sx={{ fontSize: 17 }} />
                            Start / Voice Preview
                          </button>
                          <button
                            type="button"
                            className={`btn btn-sm rounded-pill px-3 fw-semibold d-flex align-items-center gap-1 ${showSteps ? 'btn-secondary' : 'gm-btn-subtle'}`}
                            aria-expanded={showSteps}
                            onClick={(e) => {
                              e.stopPropagation()
                              setShowSteps((v) => !v)
                            }}
                          >
                            <FormatListBulletedRoundedIcon sx={{ fontSize: 17 }} />
                            Steps
                          </button>
                        </div>

                        {/* Screen-reader friendly text step list */}
                        {showSteps && (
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
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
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
